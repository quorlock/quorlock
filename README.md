# Quorlock

A smart vault for Robinhood Chain whose owner key is post-quantum. You sign with ML-DSA-65 (NIST FIPS 204), and the vault contract verifies every signature on-chain in plain EVM code: no precompile, no new chain, no trusted server.

Website and wallet: [quorlock.xyz](https://quorlock.xyz) · Guide: [quorlock.xyz/docs](https://quorlock.xyz/docs)

> The contracts have not been audited. The wallet and CLI cap mainnet vaults at 0.05 ETH; the contracts themselves do not enforce a cap.

## Deployments

| Contract | Robinhood Chain testnet (46630) | Robinhood Chain mainnet (4663) |
|---|---|---|
| Vault factory | `0x92c695910cE69995eE830Cf61EC970F25e27AcE2` | `0x55e5DDc6245A9b8eaD08d659A77c10bA3B3F0fdA` |
| ML-DSA-65 verifier | `0x0CcC65E05fC1CEAb69196aEf245308bFEc40955d` | `0xF882e2c116943eC6FdF9533b7c1747af7FC5299c` |
| Vault implementation | `0x28A1E9E80BBA723f056d85Af0Ed2305c388D65a7` | `0xC6F67B5054eb7e0745FDf3A90bE017A9F8c692a9` |

## Repository

| Folder | What it is |
|---|---|
| [`contracts/`](contracts) | Solidity (Foundry): the ML-DSA-65 verifier, the vault and its factory |
| [`wallet/`](wallet) | Browser wallet (Vite). Keys are generated and used only in the tab |
| [`signer/`](signer) | `sign.mjs`, a command-line wallet for every vault action |
| [`sdk/`](sdk) | x402 helpers so AI agents can pay APIs from a vault allowance |
| [`agent/`](agent) | `pq`, a coding agent for the terminal |
| [`web/`](web) | The quorlock.xyz site (Next.js, static export) |
| [`admin-server/`](admin-server) | Small service behind the site's settings page |

Each folder has its own README with setup and test commands.

## Quick start

```sh
# contracts
cd contracts && forge test

# wallet
cd wallet && npm install && npm run dev

# command-line wallet against testnet
cd signer && npm install
node sign.mjs keygen --out owner.key
FACTORY=0x92c695910cE69995eE830Cf61EC970F25e27AcE2 node sign.mjs create-vault --key owner.key
```

## Security

Found a vulnerability? Please report it privately through a [GitHub security advisory](https://github.com/quorlock/quorlock/security/advisories/new) rather than a public issue.
