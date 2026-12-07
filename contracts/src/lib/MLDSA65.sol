// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Shake} from "./Shake.sol";

/// @title ML-DSA-65 verification (FIPS 204, pure mode, empty context)
/// @notice Polynomials live in memory as 256 words; coefficients are kept in [0, Q).
/// @dev Two key sources are supported:
///      - a raw public key (1952 bytes): Â is expanded with SHAKE128 on every call (expensive);
///      - an expanded key blob produced by `expandKey`: tr || NTT(t1·2^d) || Â, coefficients packed
///        as 3 big-endian bytes. Verification with a blob skips ExpandA, H(pk) and the t1 NTTs.
library MLDSA65 {
    uint256 internal constant Q = 8380417;
    uint256 internal constant K = 6;
    uint256 internal constant L = 5;
    uint256 internal constant GAMMA1 = 1 << 19;
    uint256 internal constant GAMMA2 = 261888; // (Q-1)/32
    uint256 internal constant BETA = 196; // tau * eta
    uint256 internal constant OMEGA = 55;
    uint256 internal constant TAU = 49;
    uint256 internal constant F_INV = 8347681; // 256^-1 mod Q

    uint256 internal constant PK_BYTES = 1952;
    uint256 internal constant SIG_BYTES = 3309;
    uint256 internal constant CTILDE_BYTES = 48;
    uint256 internal constant Z_OFFSET = 48;
    uint256 internal constant HINT_OFFSET = 48 + 5 * 640;

    uint256 internal constant POLY_BYTES = 8192; // in-memory poly: 256 words
    uint256 internal constant PACKED_POLY = 768; // 256 * 3 bytes
    uint256 internal constant EXPANDED_BYTES = 64 + (K + K * L) * PACKED_POLY; // 27712
    uint256 internal constant EXP_T1 = 64;
    uint256 internal constant EXP_A = 64 + K * PACKED_POLY;

    // zetas[k] = 1753^brv8(k) mod Q, 3 bytes each
    bytes internal constant ZETAS = hex"000001495e023975673965694f062b53df734fe0334f066b76b1ae360dd528edb0207fe439728370894a0881926d3dc84c729441e0b428a3d266528a4a18a77940340a52ee6b7d814e9f1d1a28772571df1649ee7611bd492bb72af69722d8d536f72a30911e29d13f49267350685f2010a23887f711b2c30603a40e2bed10b72c4a5f351f9d15428cd43177f420e612341c1d1ad87373668149553f3952f662564a65ad05439a1c53aa5f30b622087f383b0e6d2c83da1c496e330e2b1c5b702ee3f1137eb957a9303ac6ef3fd54c4eb2ea503ee17bb1752648b41ef2561d90a245a6d42ae59b52589c6ef1f53f7288175102075d591187ba52aca9773e9e0296d82592ec4cff12404ce84aa5821e54e64f16c11a7e7903978f4e481731b8595884cc1b48275b63d05d787a35225e400c7e6c09d15bd5326bc4d3258ecb2e534c097a6c3b88206d285c2ca4f8337caa14b2a055853628f18655795d4af670234a8675e82678de6605528c7adf590f6e175bf3da459b7e628b345dbecb1a9e7b0006d96257c5574b3c69a8ef28983864b5fe7ef8f52a4e78120a230154a809b7ff435e87437ff85cd5b44dc04e4728af7f735d0c8d0d0f66d55a6d8061ab98185d96437f314682986629604bd57928de06465d8d49b0e309b4347c0db35a68b0409ba964d3d521762a658591246e3948c39b7bc7594f5859392db223092312eb67454df230c31c28542413232e7faf802dbfcb022a0b7e832c26587a6b3375095b766be1cc5e061e78e00d628c373da6044ae53c1f1d686330bb7361b85ea06c671ac7201fc65ba4ff60d77208f2016de024080e6d56038e6956881e6d3e2603bd6a9dfa07c0176dbfd474d0bd63e1e35195737ab60d2867ba2decd458018c3f4cf50b7009427e233cbd372733336739571a4b5d1969261ef20611c14e4c76c83cf42f7fb19a6af66c2e16693352d6034760085260741e782f63166f0a1107c0f1776d0b0d1ff03458240223d468c5595e88852faa3223fc655e694251e0ed65adb32ca5e679e1fe7b406435e1dd433aac464ade1cfe1473f1ce10170e74b6d7";

    // ------------------------------------------------------------------ public entry points

    /// @notice Verifies `sig` on `message` under raw public key `pk`.
    function verify(bytes memory pk, bytes memory message, bytes memory sig) internal pure returns (bool) {
        if (pk.length != PK_BYTES) return false;
        return _verify(pk, false, message, sig);
    }

    /// @notice Verifies `sig` on `message` under an expanded key produced by `expandKey`.
    function verifyExpanded(bytes memory blob, bytes memory message, bytes memory sig) internal pure returns (bool) {
        if (blob.length != EXPANDED_BYTES) return false;
        return _verify(blob, true, message, sig);
    }

    /// @notice Precomputes tr, NTT(t1·2^d) and Â for a public key.
    function expandKey(bytes memory pk) internal pure returns (bytes memory blob) {
        require(pk.length == PK_BYTES, "MLDSA65: bad pk length");
        blob = new bytes(EXPANDED_BYTES);
        uint256 dst = _data(blob);
        bytes memory tr = Shake.shake(pk, Shake.RATE256, 64);
        assembly ("memory-safe") {
            mstore(dst, mload(add(tr, 32)))
            mstore(add(dst, 32), mload(add(tr, 64)))
        }
        bytes memory zetas = ZETAS;
        uint256 zt = _data(zetas);
        uint256 tmp = _allocPoly();
        for (uint256 i; i < K; i++) {
            _decodeT1(_data(pk), i, tmp);
            _ntt(tmp, zt);
            _pack(tmp, dst + EXP_T1 + i * PACKED_POLY);
        }
        uint256 st = Shake.newState();
        uint256 seed = _seed(pk);
        for (uint256 i; i < K; i++) {
            for (uint256 j; j < L; j++) {
                _rejNttPoly(st, seed, j, i, tmp);
                _pack(tmp, dst + EXP_A + (i * L + j) * PACKED_POLY);
            }
        }
    }

    // ------------------------------------------------------------------ core

    /// @dev Working pointers for one verification (kept in memory to avoid stack-too-deep).
    struct Ctx {
        uint256 st; // SHAKE state
        uint256 zt; // zetas table
        uint256 zHat; // NTT(z), L polys
        uint256 cHat; // NTT(c)
        uint256 acc;
        uint256 tmp;
        uint256 kd; // key data (raw pk or expanded blob)
        uint256 seed; // rho || col || row (raw pk only)
        uint256 w1; // mu || w1Encode(w1) buffer data
        bool expanded;
    }

    function _verify(bytes memory key, bool expanded, bytes memory message, bytes memory sig)
        private
        pure
        returns (bool)
    {
        if (sig.length != SIG_BYTES) return false;
        uint256 s = _data(sig);

        // h <- HintBitUnpack (bitmaps)
        (bool hintOk, uint256[6] memory h) = _decodeHints(s + HINT_OFFSET);
        if (!hintOk) return false;

        bytes memory zetas = ZETAS;
        Ctx memory c;
        c.zt = _data(zetas);
        c.expanded = expanded;
        c.kd = _data(key);

        // z with ||z||inf < gamma1 - beta, then NTT(z)
        c.zHat = _alloc(L * POLY_BYTES);
        for (uint256 j; j < L; j++) {
            uint256 p = c.zHat + j * POLY_BYTES;
            if (!_decodeZ(s + Z_OFFSET + j * 640, p)) return false;
            _ntt(p, c.zt);
        }

        c.st = Shake.newState();

        // cHat = NTT(SampleInBall(c~))
        c.cHat = _allocPoly();
        _sampleInBall(c.st, s, c.cHat);
        _ntt(c.cHat, c.zt);

        // buffer mu || w1Encode(w1), mu = H(tr || 0x00 || 0x00 || M, 64)
        bytes memory buf = new bytes(64 + K * 128);
        c.w1 = _data(buf);
        _mu(c, key, message);

        c.acc = _allocPoly();
        c.tmp = _allocPoly();
        if (!expanded) c.seed = _seed(key);
        for (uint256 i; i < K; i++) {
            _row(c, i);
            _useHintPack(c.acc, h[i], c.w1 + 64 + i * 128);
        }

        // c~' = H(mu || w1Encode(w1), 48) must equal c~
        Shake.absorb(c.st, c.w1, buf.length, Shake.RATE256);
        uint256 o = Shake.out(c.st);
        bool ok;
        assembly ("memory-safe") {
            let mask := not(shr(128, not(0))) // first 16 bytes
            ok := and(eq(mload(o), mload(s)), eq(and(mload(add(o, 32)), mask), and(mload(add(s, 32)), mask)))
        }
        return ok;
    }

    function _mu(Ctx memory c, bytes memory key, bytes memory message) internal pure {
        bytes memory tr;
        if (c.expanded) {
            tr = new bytes(64);
            uint256 src = c.kd;
            assembly ("memory-safe") {
                mstore(add(tr, 32), mload(src))
                mstore(add(tr, 64), mload(add(src, 32)))
            }
        } else {
            tr = Shake.shake(key, Shake.RATE256, 64);
        }
        bytes memory mu = Shake.shake(abi.encodePacked(tr, hex"0000", message), Shake.RATE256, 64);
        uint256 b = c.w1;
        assembly ("memory-safe") {
            mstore(b, mload(add(mu, 32)))
            mstore(add(b, 32), mload(add(mu, 64)))
        }
    }

    /// @dev acc = NTT^-1( sum_j A[i][j]*zHat[j] - cHat*t1Hat[i] ) (without the 256^-1 factor)
    function _row(Ctx memory c, uint256 i) internal pure {
        uint256 acc = c.acc;
        _zero(acc);
        for (uint256 j; j < L; j++) {
            uint256 zj = c.zHat + j * POLY_BYTES;
            if (c.expanded) {
                _mulAccPacked(acc, c.kd + EXP_A + (i * L + j) * PACKED_POLY, zj);
            } else {
                _rejNttPoly(c.st, c.seed, j, i, c.tmp);
                _mulAcc(acc, c.tmp, zj);
            }
        }
        if (c.expanded) {
            _mulSubPacked(acc, c.kd + EXP_T1 + i * PACKED_POLY, c.cHat);
        } else {
            _decodeT1(c.kd, i, c.tmp);
            _ntt(c.tmp, c.zt);
            _mulSub(acc, c.tmp, c.cHat);
        }
        _invNtt(acc, c.zt);
    }

    // ------------------------------------------------------------------ memory helpers

    function _data(bytes memory b) internal pure returns (uint256 p) {
        assembly ("memory-safe") {
            p := add(b, 32)
        }
    }

    function _alloc(uint256 n) internal pure returns (uint256 p) {
        assembly ("memory-safe") {
            p := mload(0x40)
            mstore(0x40, add(p, n))
        }
    }

    function _allocPoly() internal pure returns (uint256) {
        return _alloc(POLY_BYTES);
    }

    function _zero(uint256 p) internal pure {
        assembly ("memory-safe") {
            for { let i := 0 } lt(i, 8192) { i := add(i, 32) } { mstore(add(p, i), 0) }
        }
    }

    /// @dev 34-byte seed buffer ρ || col || row, with ρ copied from the key.
    function _seed(bytes memory pk) internal pure returns (uint256 seed) {
        seed = _alloc(64);
        assembly ("memory-safe") {
            mstore(seed, mload(add(pk, 32)))
            mstore(add(seed, 32), 0)
        }
    }

    // ------------------------------------------------------------------ NTT

    /// @dev Forward NTT (FIPS 204 Alg. 41) with lazy reduction: inputs < Q, outputs < 9Q.
    function _ntt(uint256 p, uint256 zt) internal pure {
        assembly ("memory-safe") {
            let zp := zt // zeta pointer, advanced by 3 bytes per block (m starts at 1)
            let pend := add(p, 8192)
            for { let lenB := 4096 } gt(lenB, 32) { lenB := shr(1, lenB) } {
                let step := shl(1, lenB)
                for { let j0 := p } lt(j0, pend) { j0 := add(j0, step) } {
                    zp := add(zp, 3)
                    let z := shr(232, mload(zp))
                    let end := add(j0, lenB)
                    for { let j := j0 } lt(j, end) { j := add(j, 64) } {
                        let hiP := add(j, lenB)
                        let t := mulmod(z, mload(hiP), Q)
                        let w := mload(j)
                        mstore(hiP, add(w, sub(Q, t)))
                        mstore(j, add(w, t))
                        let j1 := add(j, 32)
                        hiP := add(hiP, 32)
                        t := mulmod(z, mload(hiP), Q)
                        w := mload(j1)
                        mstore(hiP, add(w, sub(Q, t)))
                        mstore(j1, add(w, t))
                    }
                }
            }
            // len = 1
            for { let j := p } lt(j, pend) { j := add(j, 64) } {
                zp := add(zp, 3)
                let hiP := add(j, 32)
                let t := mulmod(shr(232, mload(zp)), mload(hiP), Q)
                let w := mload(j)
                mstore(hiP, add(w, sub(Q, t)))
                mstore(j, add(w, t))
            }
        }
    }

    /// @dev Inverse NTT (FIPS 204 Alg. 42) without the final 256^-1 scaling (applied in
    ///      _useHintPack). Lazy reduction: accepts inputs < 6Q; outputs are not reduced.
    function _invNtt(uint256 p, uint256 zt) internal pure {
        assembly ("memory-safe") {
            let big := shl(12, Q) // > every intermediate value
            let zp := add(zt, 765) // zetas[255]
            let pend := add(p, 8192)
            // len = 1
            for { let j := p } lt(j, pend) { j := add(j, 64) } {
                let z := sub(Q, shr(232, mload(zp)))
                zp := sub(zp, 3)
                let hiP := add(j, 32)
                let t := mload(j)
                let u := mload(hiP)
                mstore(j, add(t, u))
                mstore(hiP, mulmod(z, add(t, sub(big, u)), Q))
            }
            for { let lenB := 64 } lt(lenB, 8192) { lenB := shl(1, lenB) } {
                let step := shl(1, lenB)
                for { let j0 := p } lt(j0, pend) { j0 := add(j0, step) } {
                    let z := sub(Q, shr(232, mload(zp)))
                    zp := sub(zp, 3)
                    let end := add(j0, lenB)
                    for { let j := j0 } lt(j, end) { j := add(j, 64) } {
                        let hiP := add(j, lenB)
                        let t := mload(j)
                        let u := mload(hiP)
                        mstore(j, add(t, u))
                        mstore(hiP, mulmod(z, add(t, sub(big, u)), Q))
                        let j1 := add(j, 32)
                        hiP := add(hiP, 32)
                        t := mload(j1)
                        u := mload(hiP)
                        mstore(j1, add(t, u))
                        mstore(hiP, mulmod(z, add(t, sub(big, u)), Q))
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------------ pointwise

    /// @dev acc += a*b (lazy, no final reduction)
    function _mulAcc(uint256 acc, uint256 a, uint256 b) internal pure {
        assembly ("memory-safe") {
            for { let end := add(acc, 8192) } lt(acc, end) {} {
                mstore(acc, add(mload(acc), mulmod(mload(a), mload(b), Q)))
                mstore(add(acc, 32), add(mload(add(acc, 32)), mulmod(mload(add(a, 32)), mload(add(b, 32)), Q)))
                acc := add(acc, 64)
                a := add(a, 64)
                b := add(b, 64)
            }
        }
    }

    /// @dev acc += Q - a*b (lazy)
    function _mulSub(uint256 acc, uint256 a, uint256 b) internal pure {
        assembly ("memory-safe") {
            for { let end := add(acc, 8192) } lt(acc, end) {} {
                mstore(acc, add(mload(acc), sub(Q, mulmod(mload(a), mload(b), Q))))
                mstore(add(acc, 32), add(mload(add(acc, 32)), sub(Q, mulmod(mload(add(a, 32)), mload(add(b, 32)), Q))))
                acc := add(acc, 64)
                a := add(a, 64)
                b := add(b, 64)
            }
        }
    }

    /// @dev acc += a*b (lazy, no final reduction); a is packed 3 bytes per coefficient
    function _mulAccPacked(uint256 acc, uint256 a, uint256 b) internal pure {
        assembly ("memory-safe") {
            for { let end := add(acc, 8192) } lt(acc, end) {} {
                mstore(acc, add(mload(acc), mulmod(shr(232, mload(a)), mload(b), Q)))
                mstore(add(acc, 32), add(mload(add(acc, 32)), mulmod(shr(232, mload(add(a, 3))), mload(add(b, 32)), Q)))
                acc := add(acc, 64)
                a := add(a, 6)
                b := add(b, 64)
            }
        }
    }

    /// @dev acc += Q - a*b (lazy); a is packed 3 bytes per coefficient
    function _mulSubPacked(uint256 acc, uint256 a, uint256 b) internal pure {
        assembly ("memory-safe") {
            for { let end := add(acc, 8192) } lt(acc, end) {} {
                mstore(acc, add(mload(acc), sub(Q, mulmod(shr(232, mload(a)), mload(b), Q))))
                mstore(add(acc, 32), add(mload(add(acc, 32)), sub(Q, mulmod(shr(232, mload(add(a, 3))), mload(add(b, 32)), Q))))
                acc := add(acc, 64)
                a := add(a, 6)
                b := add(b, 64)
            }
        }
    }

    /// @dev Writes 256 coefficients (reduced mod Q) as 3 big-endian bytes each, without touching
    ///      bytes past the end.
    function _pack(uint256 p, uint256 dst) internal pure {
        assembly ("memory-safe") {
            let keep := shr(24, not(0))
            for { let end := add(p, 8192) } lt(p, end) { p := add(p, 32) } {
                mstore(dst, or(shl(232, mod(mload(p), Q)), and(mload(dst), keep)))
                dst := add(dst, 3)
            }
        }
    }

    // ------------------------------------------------------------------ decoding

    /// @dev t1[i] · 2^13 mod Q. t1 is packed 10 bits per coefficient, little-endian.
    function _decodeT1(uint256 pk, uint256 i, uint256 out) internal pure {
        assembly ("memory-safe") {
            let src := add(add(pk, 32), mul(i, 320))
            for { let g := 0 } lt(g, 64) { g := add(g, 1) } {
                let w := mload(add(src, mul(g, 5)))
                let v := or(
                    or(or(byte(0, w), shl(8, byte(1, w))), or(shl(16, byte(2, w)), shl(24, byte(3, w)))),
                    shl(32, byte(4, w))
                )
                let o := add(out, shl(7, g))
                mstore(o, mod(shl(13, and(v, 1023)), Q))
                mstore(add(o, 32), mod(shl(13, and(shr(10, v), 1023)), Q))
                mstore(add(o, 64), mod(shl(13, and(shr(20, v), 1023)), Q))
                mstore(add(o, 96), mod(shl(13, and(shr(30, v), 1023)), Q))
            }
        }
    }

    /// @dev z = γ1 − (20-bit value), returned mod Q. Returns false if ||z||∞ ≥ γ1 − β.
    function _decodeZ(uint256 src, uint256 out) internal pure returns (bool ok) {
        assembly ("memory-safe") {
            let bad := 0
            let lo := BETA
            let hi := sub(shl(20, 1), BETA) // 2γ1 − β
            let base := add(GAMMA1, Q)
            for { let g := 0 } lt(g, 128) { g := add(g, 1) } {
                let w := mload(add(src, mul(g, 5)))
                let v := or(
                    or(or(byte(0, w), shl(8, byte(1, w))), or(shl(16, byte(2, w)), shl(24, byte(3, w)))),
                    shl(32, byte(4, w))
                )
                let c0 := and(v, 0xfffff)
                let c1 := shr(20, v)
                bad := or(bad, or(iszero(and(gt(c0, lo), lt(c0, hi))), iszero(and(gt(c1, lo), lt(c1, hi)))))
                let o := add(out, shl(6, g))
                mstore(o, mod(sub(base, c0), Q))
                mstore(add(o, 32), mod(sub(base, c1), Q))
            }
            ok := iszero(bad)
        }
    }

    /// @dev FIPS 204 Algorithm 21 (HintBitUnpack). Each row's hint is returned as a 256-bit bitmap.
    function _decodeHints(uint256 y) internal pure returns (bool ok, uint256[6] memory h) {
        assembly ("memory-safe") {
            function at(p, i) -> v {
                v := byte(0, mload(add(p, i)))
            }
            ok := 1
            let idx := 0
            for { let i := 0 } and(lt(i, 6), ok) { i := add(i, 1) } {
                let cnt := at(y, add(OMEGA, i))
                if or(lt(cnt, idx), gt(cnt, OMEGA)) { ok := 0 }
                let first := idx
                let bm := 0
                for {} and(lt(idx, cnt), ok) { idx := add(idx, 1) } {
                    let cur := at(y, idx)
                    if and(gt(idx, first), iszero(lt(at(y, sub(idx, 1)), cur))) { ok := 0 }
                    bm := or(bm, shl(cur, 1))
                }
                mstore(add(h, shl(5, i)), bm)
            }
            for { let i := idx } and(lt(i, OMEGA), ok) { i := add(i, 1) } {
                if at(y, i) { ok := 0 }
            }
        }
    }

    // ------------------------------------------------------------------ sampling

    /// @dev Â[row][col] = RejNTTPoly(ρ || col || row) via SHAKE128.
    function _rejNttPoly(uint256 st, uint256 seed, uint256 col, uint256 row, uint256 out) internal pure {
        assembly ("memory-safe") {
            mstore8(add(seed, 32), col)
            mstore8(add(seed, 33), row)
        }
        Shake.absorb(st, seed, 34, Shake.RATE128);
        uint256 buf = Shake.out(st);
        uint256 j;
        while (true) {
            assembly ("memory-safe") {
                for { let pos := 0 } and(lt(pos, 168), lt(j, 256)) { pos := add(pos, 3) } {
                    let w := shr(232, mload(add(buf, pos)))
                    let v := or(or(shr(16, w), and(w, 0xff00)), shl(16, and(w, 0x7f)))
                    if lt(v, Q) {
                        mstore(add(out, shl(5, j)), v)
                        j := add(j, 1)
                    }
                }
            }
            if (j == 256) break;
            Shake.squeezeNext(st, Shake.RATE128);
        }
    }

    /// @dev FIPS 204 Algorithm 29: c with τ coefficients in {−1, 1}, seeded by all 48 bytes of c̃.
    function _sampleInBall(uint256 st, uint256 ctilde, uint256 out) internal pure {
        _zero(out);
        Shake.absorb(st, ctilde, CTILDE_BYTES, Shake.RATE256);
        uint256 buf = Shake.out(st);
        uint256 signs;
        assembly ("memory-safe") {
            let x := shr(192, mload(buf))
            x := or(shl(8, and(x, 0x00ff00ff00ff00ff)), and(shr(8, x), 0x00ff00ff00ff00ff))
            x := or(shl(16, and(x, 0x0000ffff0000ffff)), and(shr(16, x), 0x0000ffff0000ffff))
            signs := and(or(shl(32, x), shr(32, x)), 0xffffffffffffffff)
        }
        uint256 pos = 8;
        for (uint256 i = 256 - TAU; i < 256; i++) {
            uint256 b;
            while (true) {
                if (pos == Shake.RATE256) {
                    Shake.squeezeNext(st, Shake.RATE256);
                    pos = 0;
                }
                assembly ("memory-safe") {
                    b := byte(0, mload(add(buf, pos)))
                }
                pos++;
                if (b <= i) break;
            }
            // c[i] = c[b]; c[b] = (−1)^sign
            uint256 v = (signs & 1) == 1 ? Q - 1 : 1;
            assembly ("memory-safe") {
                let pb := add(out, shl(5, b))
                mstore(add(out, shl(5, i)), mload(pb))
                mstore(pb, v)
            }
            signs >>= 1;
        }
    }

    // ------------------------------------------------------------------ hints

    /// @dev Scales by 256^-1, applies UseHint (FIPS 204 Alg. 40, gamma2 = (Q-1)/32) and writes
    ///      w1Encode (4 bits per coefficient, low nibble first).
    ///      Decompose: r1 = floor(r / 2gamma2) + [r mod 2gamma2 > gamma2], taken mod 16 (this also
    ///      covers the r - r0 = Q - 1 case, where r1 must be 0). r0 > 0 iff r mod 2gamma2 is in
    ///      (0, gamma2].
    function _useHintPack(uint256 acc, uint256 hint, uint256 dst) internal pure {
        assembly ("memory-safe") {
            for { let k := 0 } lt(k, 128) { k := add(k, 1) } {
                let r := mulmod(mload(acc), F_INV, Q)
                let r0p := mod(r, 523776)
                let lo := and(add(add(div(r, 523776), gt(r0p, 261888)), mul(and(hint, 1), sub(15, mul(14, lt(sub(r0p, 1), 261888))))), 15)
                r := mulmod(mload(add(acc, 32)), F_INV, Q)
                r0p := mod(r, 523776)
                let hi := and(add(add(div(r, 523776), gt(r0p, 261888)), mul(and(shr(1, hint), 1), sub(15, mul(14, lt(sub(r0p, 1), 261888))))), 15)
                mstore8(add(dst, k), or(lo, shl(4, hi)))
                hint := shr(2, hint)
                acc := add(acc, 64)
            }
        }
    }
}
