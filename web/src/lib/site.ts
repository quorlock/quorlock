// Single source of truth for brand, links and measured numbers.
// Gas figures come from the Phase 1-3 test runs (forge gas report, e2e and wallet UI tests).

export const BRAND = "Quorlock";
export const SITE_URL = "https://quorlock.xyz";
export const X_HANDLE = "@quorlockapp";
export const TICKER = "$QUOR";
export const TAGLINE = "Post-quantum smart vault for Robinhood Chain";

export const LINKS = {
  wallet: "/app/index.html",
  walletDownload: "/downloads/quorlock-wallet.html",
  docs: "/docs/",
  download: "/download/",
  try: "/try/",
  benchmark: "/benchmark/",
  tokenomics: "/tokenomics/",
  x: "https://x.com/quorlockapp",
  github: "https://github.com/quorlock",
  faucet: "https://faucet.testnet.chain.robinhood.com",
  pqReleases: "https://github.com/quorlock/quorlock/releases/latest",
};

const PQ_DL = "https://github.com/quorlock/quorlock/releases/latest/download/";
// pq downloads: the installer scripts (served from this site) and the raw release binaries.
export const PQ_DOWNLOADS = {
  installers: [
    { label: "install.ps1", sub: "Windows installer", href: "/install.ps1" },
    { label: "install.sh", sub: "macOS / Linux installer", href: "/install.sh" },
  ],
  binaries: [
    { label: "Windows x64", file: "pq-windows-x64.exe", href: PQ_DL + "pq-windows-x64.exe" },
    { label: "macOS Apple silicon", file: "pq-macos-arm64", href: PQ_DL + "pq-macos-arm64" },
    { label: "Linux x64", file: "pq-linux-x64", href: PQ_DL + "pq-linux-x64" },
    { label: "Linux arm64", file: "pq-linux-arm64", href: PQ_DL + "pq-linux-arm64" },
  ],
};

export const NETWORKS = {
  testnet: {
    name: "Robinhood Chain testnet",
    chainId: 46630,
    rpc: "https://rpc.testnet.chain.robinhood.com/rpc",
    explorer: "https://explorer.testnet.chain.robinhood.com",
  },
  mainnet: {
    name: "Robinhood Chain mainnet",
    chainId: 4663,
    rpc: "https://rpc.mainnet.chain.robinhood.com",
    explorer: "https://robinhoodchain.blockscout.com",
  },
};

/** Contracts live on Robinhood Chain testnet (deployed 2026-12-07). */
export const TESTNET_CONTRACTS = {
  factory: "0x92c695910cE69995eE830Cf61EC970F25e27AcE2",
  verifier: "0x0CcC65E05fC1CEAb69196aEf245308bFEc40955d",
  implementation: "0x28A1E9E80BBA723f056d85Af0Ed2305c388D65a7",
};

/** Contracts live on Robinhood Chain mainnet (deployed 2026-12-07). */
export const MAINNET_CONTRACTS = {
  factory: "0x55e5DDc6245A9b8eaD08d659A77c10bA3B3F0fdA",
  verifier: "0xF882e2c116943eC6FdF9533b7c1747af7FC5299c",
  implementation: "0xC6F67B5054eb7e0745FDf3A90bE017A9F8c692a9",
};

export const SIZES = { publicKey: 1952, signature: 3309, cTilde: 48 };

/** Whole-transaction gas, measured on a local chain. */
export const GAS = [
  { id: "send", action: "Owner action, key registered", gas: 4_110_000, note: "ETH or token transfer" },
  { id: "allowance", action: "Set or revoke agent allowance", gas: 4_150_000, note: "owner action on the vault itself" },
  { id: "rotate", action: "Rotate owner key", gas: 4_550_000, note: "stores the new 1,952-byte key" },
  { id: "unregistered", action: "Owner action, key not registered", gas: 21_570_000, note: "expands the key on every call" },
  { id: "register", action: "Register a key", gas: 24_500_000, note: "once per key" },
  { id: "create", action: "Create a vault", gas: 650_000, note: "EIP-1167 clone" },
] as const;

export const AGENT_PAYMENT_GAS = 74_000; // agentPay incl. base transaction cost

/** Gas of the verifier's building blocks (forge ProfileTest). */
export const PROFILE = [
  { part: "Keccak-f[1600] permutation", gas: 86_286, perVerify: "9 / ~174" },
  { part: "Forward NTT, one polynomial", gas: 130_077, perVerify: "6 / 12" },
  { part: "Inverse NTT, one polynomial", gas: 133_100, perVerify: "6" },
  { part: "Pointwise multiply-add (packed Â)", gas: 24_602, perVerify: "36" },
  { part: "UseHint + w1Encode, one polynomial", gas: 45_068, perVerify: "6" },
];

export const TEST_COUNTS = { solidity: 46, e2e: 16, walletUi: 10 };
