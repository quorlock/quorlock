// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {MLDSA65Verifier} from "../src/MLDSA65Verifier.sol";
import {PQVault} from "../src/PQVault.sol";
import {PQVaultFactory} from "../src/PQVaultFactory.sol";
import {IMLDSA65Verifier} from "../src/interfaces/IMLDSA65Verifier.sol";
import {PQ} from "./utils/PQ.sol";
import {MockERC20, Target} from "./mocks/MockERC20.sol";

contract PQVaultTest is Test {
    bytes32 constant OWNER_SEED = keccak256("owner seed");
    bytes32 constant NEW_SEED = keccak256("rotated seed");
    uint256 constant GAS = 200_000;

    MLDSA65Verifier verifier;
    PQVaultFactory factory;
    PQVault vault;
    MockERC20 usdg;
    Target target;
    bytes pk;

    address relayer = makeAddr("relayer");
    address agent = makeAddr("agent");
    address alice = makeAddr("alice");

    function setUp() public {
        vm.warp(1_800_000_000);
        verifier = new MLDSA65Verifier();
        factory = new PQVaultFactory(verifier);
        usdg = new MockERC20();
        target = new Target();
        pk = PQ.keygen(OWNER_SEED);
        vault = PQVault(payable(factory.createVault(pk, bytes32(0), address(0))));
        verifier.register(pk); // most tests use the cheaper registered path
        vm.deal(address(vault), 10 ether);
        usdg.mint(address(vault), 1_000e6);
    }

    // ------------------------------------------------------------------ helpers

    struct Call {
        address target;
        uint256 value;
        bytes data;
        uint256 gasLimit;
        uint256 deadline;
    }

    function _call(address to, uint256 value, bytes memory data) internal view returns (Call memory) {
        return Call(to, value, data, GAS, block.timestamp + 30 minutes);
    }

    function _sign(bytes32 seed, PQVault v, uint256 n, Call memory c) internal returns (bytes memory) {
        bytes32 d = v.hashExecute(n, c.target, c.value, c.data, c.gasLimit, c.deadline);
        return PQ.sign(seed, abi.encodePacked(d));
    }

    function _exec(Call memory c, bytes memory sig) internal {
        vm.prank(relayer);
        vault.execute(c.target, c.value, c.data, c.gasLimit, c.deadline, sig);
    }

    function _selfCall(bytes memory data) internal {
        Call memory c = _call(address(vault), 0, data);
        c.gasLimit = 1_000_000; // key rotation writes 1952 bytes of code
        _exec(c, _sign(OWNER_SEED, vault, vault.nonce(), c));
    }

    // ------------------------------------------------------------------ execute

    function test_execute_sendsEth_registeredKey() public {
        Call memory c = _call(alice, 0.001 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        uint256 g = gasleft();
        _exec(c, sig);
        console.log("owner action (registered key) gas", g - gasleft());
        assertEq(alice.balance, 0.001 ether);
        assertEq(vault.nonce(), 1);
    }

    function test_execute_unregisteredKey_usesFullVerify() public {
        PQVault v2 = PQVault(payable(factory.createVault(PQ.keygen(NEW_SEED), bytes32(uint256(7)), address(0))));
        vm.deal(address(v2), 1 ether);
        assertFalse(v2.isOwnerKeyRegistered());
        Call memory c = _call(alice, 0.5 ether, "");
        bytes memory sig = _sign(NEW_SEED, v2, 0, c);
        uint256 g = gasleft();
        v2.execute(c.target, c.value, c.data, c.gasLimit, c.deadline, sig);
        console.log("owner action (unregistered key) gas", g - gasleft());
        assertEq(alice.balance, 0.5 ether);
    }

    function test_execute_erc20Transfer() public {
        Call memory c = _call(address(usdg), 0, abi.encodeCall(MockERC20.transfer, (alice, 25e6)));
        _exec(c, _sign(OWNER_SEED, vault, 0, c));
        assertEq(usdg.balanceOf(alice), 25e6);
    }

    function test_replay_rejected() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        _exec(c, sig);
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
        assertEq(alice.balance, 1 ether);
    }

    function test_relayerCannotChangeValue() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        c.value = 2 ether;
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_relayerCannotChangeTarget() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        c.target = relayer;
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_relayerCannotChangeData() public {
        Call memory c = _call(address(usdg), 0, abi.encodeCall(MockERC20.transfer, (alice, 1e6)));
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        c.data = abi.encodeCall(MockERC20.transfer, (relayer, 1e6));
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_relayerCannotChangeGasOrDeadline() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        c.gasLimit = GAS + 1;
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
        c.gasLimit = GAS;
        c.deadline += 1;
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_tamperedSignature_rejected() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        sig[100] = bytes1(uint8(sig[100]) ^ 0x80);
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_wrongKey_rejected() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(NEW_SEED, vault, 0, c);
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_deadlinePassed_rejected() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        vm.warp(c.deadline + 1);
        vm.expectRevert(PQVault.Expired.selector);
        _exec(c, sig);
    }

    function test_futureNonce_rejected() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 1, c);
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_otherChain_rejected() public {
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        vm.chainId(4663);
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, sig);
    }

    function test_signatureForOtherVault_rejected() public {
        PQVault v2 = PQVault(payable(factory.createVault(pk, bytes32(uint256(1)), address(0))));
        vm.deal(address(v2), 1 ether);
        Call memory c = _call(alice, 1 ether, "");
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c); // signed for `vault`
        vm.expectRevert(PQVault.BadSignature.selector);
        v2.execute(c.target, c.value, c.data, c.gasLimit, c.deadline, sig);
    }

    function test_innerRevert_bubbles_andNonceUnused() public {
        Call memory c = _call(address(target), 0, abi.encodeCall(Target.fail, ()));
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        vm.expectRevert(bytes("target failed"));
        _exec(c, sig);
        assertEq(vault.nonce(), 0);
    }

    function test_relayerMustForwardSignedGas() public {
        // the call needs ~1.5M gas; the owner signed 3M
        Call memory c = _call(address(target), 0, abi.encodeCall(Target.burn, (5_000)));
        c.gasLimit = 3_000_000;
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        // relayer sends enough for verification but not for the signed gas: the call runs out
        vm.prank(relayer);
        vm.expectRevert(PQVault.InsufficientGas.selector);
        vault.execute{gas: 5_000_000}(c.target, c.value, c.data, c.gasLimit, c.deadline, sig);
        assertEq(vault.nonce(), 0);
        // with enough gas it goes through
        _exec(c, sig);
        assertEq(target.hits(), 5_000);
    }

    // ------------------------------------------------------------------ rotation

    function test_rotateOwnerKey_sameAddress_oldKeyStops() public {
        bytes memory newPk = PQ.keygen(NEW_SEED);
        address before = address(vault);
        uint256 g = gasleft();
        _selfCall(abi.encodeCall(PQVault.rotateOwnerKey, (newPk)));
        console.log("rotate owner key gas (incl. test overhead)", g - gasleft());
        assertEq(address(vault), before);
        assertEq(vault.ownerKeyId(), keccak256(newPk));
        assertEq(vault.ownerPublicKey(), newPk);

        verifier.register(newPk);
        Call memory c = _call(alice, 1 ether, "");
        bytes memory oldSig = _sign(OWNER_SEED, vault, 1, c);
        vm.expectRevert(PQVault.BadSignature.selector);
        _exec(c, oldSig);
        _exec(c, _sign(NEW_SEED, vault, 1, c));
        assertEq(alice.balance, 1 ether);
    }

    function test_rotateOwnerKey_onlySelf() public {
        vm.expectRevert(PQVault.OnlySelf.selector);
        vault.rotateOwnerKey(pk);
    }

    // ------------------------------------------------------------------ allowance

    function test_allowance_eth_withinLimit() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(0), 0.05 ether, 30)));
        vm.prank(agent);
        uint256 g = gasleft();
        vault.agentPay(alice, 0.02 ether);
        console.log("agent payment (ETH) gas", g - gasleft());
        vm.prank(agent);
        vault.agentPay(alice, 0.03 ether);
        assertEq(alice.balance, 0.05 ether);
        (, uint256 remaining) = vault.allowance();
        assertEq(remaining, 0);
    }

    function test_allowance_erc20() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(usdg), 10e6, 7)));
        vm.prank(agent);
        uint256 g = gasleft();
        vault.agentPay(alice, 4e6);
        console.log("agent payment (ERC-20) gas", g - gasleft());
        assertEq(usdg.balanceOf(alice), 4e6);
    }

    function test_allowance_dailyLimitEnforced() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(0), 0.05 ether, 30)));
        vm.startPrank(agent);
        vault.agentPay(alice, 0.04 ether);
        vm.expectRevert(abi.encodeWithSelector(PQVault.DailyLimitExceeded.selector, 0.02 ether, 0.01 ether));
        vault.agentPay(alice, 0.02 ether);
        vm.stopPrank();
    }

    function test_allowance_resetsAtUtcMidnight() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(0), 0.05 ether, 30)));
        vm.prank(agent);
        vault.agentPay(alice, 0.05 ether);
        vm.warp((block.timestamp / 1 days + 1) * 1 days); // next UTC midnight
        vm.prank(agent);
        vault.agentPay(alice, 0.05 ether);
        assertEq(alice.balance, 0.1 ether);
    }

    function test_allowance_expires() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(0), 1 ether, 1)));
        vm.warp(block.timestamp + 1 days);
        vm.prank(agent);
        vm.expectRevert(PQVault.AllowanceExpired.selector);
        vault.agentPay(alice, 0.01 ether);
    }

    function test_allowance_revoke() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(0), 1 ether, 10)));
        _selfCall(abi.encodeCall(PQVault.revokeAllowance, ()));
        vm.prank(agent);
        vm.expectRevert(PQVault.NotAgent.selector);
        vault.agentPay(alice, 0.01 ether);
    }

    function test_allowance_onlyAgent() public {
        _selfCall(abi.encodeCall(PQVault.setAllowance, (agent, address(0), 1 ether, 10)));
        vm.prank(relayer);
        vm.expectRevert(PQVault.NotAgent.selector);
        vault.agentPay(relayer, 0.01 ether);
    }

    function test_allowance_onlySelfCanSet() public {
        vm.prank(agent);
        vm.expectRevert(PQVault.OnlySelf.selector);
        vault.setAllowance(agent, address(0), 1 ether, 10);
    }

    function test_allowance_durationBounds() public {
        Call memory c = _call(address(vault), 0, abi.encodeCall(PQVault.setAllowance, (agent, address(0), 1, 366)));
        bytes memory sig = _sign(OWNER_SEED, vault, 0, c);
        vm.expectRevert(PQVault.BadAllowance.selector);
        _exec(c, sig);
        c = _call(address(vault), 0, abi.encodeCall(PQVault.setAllowance, (agent, address(0), 1, 0)));
        sig = _sign(OWNER_SEED, vault, 0, c);
        vm.expectRevert(PQVault.BadAllowance.selector);
        _exec(c, sig);
    }

    // ------------------------------------------------------------------ factory

    function test_factory_predictsAddress() public {
        bytes32 salt = keccak256("x");
        address predicted = factory.predictVault(pk, salt, address(0));
        assertEq(factory.createVault(pk, salt, address(0)), predicted);
    }

    function test_factory_frontRunWithOtherVerifierGetsOtherAddress() public {
        bytes32 salt = keccak256("y");
        address predicted = factory.predictVault(pk, salt, address(0));
        address evil = address(new MLDSA65Verifier());
        address frontRun = factory.createVault(pk, salt, evil);
        assertTrue(frontRun != predicted);
        assertEq(factory.createVault(pk, salt, address(0)), predicted);
        assertEq(address(PQVault(payable(predicted)).verifier()), address(verifier));
    }

    function test_cannotReinitialize() public {
        vm.expectRevert(PQVault.AlreadyInitialized.selector);
        vault.initialize(IMLDSA65Verifier(address(1)), pk);
        PQVault impl = PQVault(payable(factory.implementation()));
        vm.expectRevert(PQVault.AlreadyInitialized.selector);
        impl.initialize(IMLDSA65Verifier(address(1)), pk);
    }
}
