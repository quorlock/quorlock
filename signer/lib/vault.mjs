// High-level PQVault operations on top of viem.
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  http,
  keccak256,
  zeroAddress,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { factoryAbi, vaultAbi, verifierAbi } from './abi.mjs';
import { chainFor, isMainnetBeta, MAINNET_BETA_CAP_WEI } from './chains.mjs';
import { executeDigest, publicKeyHex, signDigest, verifyDigest } from './digest.mjs';

export const DEFAULT_VALIDITY_SECONDS = 30 * 60;
export const GAS_LIMITS = {
  transfer: 100_000n, // inner call: ETH or ERC-20 transfer
  call: 300_000n, // arbitrary call
  allowance: 150_000n,
  rotate: 1_000_000n, // writes 1952 bytes of code
};
const GAS_MARGIN_PCT = 120n;

// ------------------------------------------------------------------ clients

/**
 * @param {{rpcUrl: string, privateKey?: `0x${string}`}} o  privateKey = gas account / relayer (ECDSA)
 */
export async function connect({ rpcUrl, privateKey }) {
  if (!rpcUrl) throw new Error('rpcUrl is required');
  const chainId = await createPublicClient({ transport: http(rpcUrl) }).getChainId();
  const chain = chainFor(chainId, rpcUrl);
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  let walletClient;
  let account;
  if (privateKey) {
    account = privateKeyToAccount(privateKey);
    walletClient = createWalletClient({ chain, transport: http(rpcUrl), account });
  }
  return { chain, chainId, publicClient, walletClient, account };
}

// ------------------------------------------------------------------ actions

/**
 * Builds an owner action and its digest. The digest is computed locally AND compared with
 * vault.hashExecute, which catches a wrong vault address, chain or ABI drift before signing.
 */
export async function prepareAction(
  publicClient,
  { vault, target, value = 0n, data = '0x', gasLimit = GAS_LIMITS.call, deadline, nonce, validitySeconds = DEFAULT_VALIDITY_SECONDS },
) {
  vault = getAddress(vault);
  target = getAddress(target);
  const chainId = await publicClient.getChainId();
  if (nonce === undefined) {
    nonce = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'nonce' });
  }
  if (deadline === undefined) {
    const block = await publicClient.getBlock();
    deadline = block.timestamp + BigInt(validitySeconds);
  }
  const action = {
    chainId,
    vault,
    nonce: BigInt(nonce),
    target,
    value: BigInt(value),
    data,
    gasLimit: BigInt(gasLimit),
    deadline: BigInt(deadline),
  };
  action.digest = executeDigest(action);
  const onchain = await publicClient.readContract({
    address: vault,
    abi: vaultAbi,
    functionName: 'hashExecute',
    args: [action.nonce, target, action.value, data, action.gasLimit, action.deadline],
  });
  if (onchain !== action.digest) throw new Error('digest does not match vault.hashExecute: wrong vault or chain?');
  return action;
}

/** Makes sure the seed's public key is the vault's current owner key. */
export async function assertOwner(publicClient, vault, seed) {
  const pk = publicKeyHex(seed);
  const id = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'ownerKeyId' });
  if (keccak256(pk) !== id) throw new Error('this key is not the owner key of the vault');
  return pk;
}

/** Signs an action with the owner seed and checks the signature locally. */
export function signAction(action, seed) {
  const signature = signDigest(seed, action.digest);
  if (!verifyDigest(publicKeyHex(seed), action.digest, signature)) throw new Error('local signature check failed');
  return { ...action, signature };
}

/** Submits a signed action. The wallet client's account (gas account or relayer) pays the gas. */
export async function submitAction(walletClient, publicClient, signed) {
  const args = [signed.target, signed.value, signed.data, signed.gasLimit, signed.deadline, signed.signature];
  const request = { address: signed.vault, abi: vaultAbi, functionName: 'execute', args, account: walletClient.account };
  const estimate = await publicClient.estimateContractGas(request);
  // The signed inner gas must be available on top of verification; the estimate covers both.
  const hash = await walletClient.writeContract({ ...request, gas: (estimate * GAS_MARGIN_PCT) / 100n });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`execute reverted in tx ${hash}`);
  return receipt;
}

// --- action builders (all return params for prepareAction)

export function transferEthParams(vault, to, amountWei) {
  return { vault, target: to, value: amountWei, data: '0x', gasLimit: GAS_LIMITS.transfer };
}

export function transferTokenParams(vault, token, to, amount) {
  return {
    vault,
    target: token,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }),
    gasLimit: GAS_LIMITS.transfer,
  };
}

export function setAllowanceParams(vault, { agent, asset = zeroAddress, dailyLimit, days }, chainId) {
  if (days < 1 || days > 365) throw new Error('days must be 1..365');
  if (isMainnetBeta(chainId) && asset === zeroAddress && BigInt(dailyLimit) > MAINNET_BETA_CAP_WEI) {
    throw new Error('mainnet beta: an ETH allowance may not exceed 0.05 ETH per day');
  }
  return {
    vault,
    target: vault,
    data: encodeFunctionData({
      abi: vaultAbi,
      functionName: 'setAllowance',
      args: [getAddress(agent), getAddress(asset), BigInt(dailyLimit), BigInt(days)],
    }),
    gasLimit: GAS_LIMITS.allowance,
  };
}

export function revokeAllowanceParams(vault) {
  return {
    vault,
    target: vault,
    data: encodeFunctionData({ abi: vaultAbi, functionName: 'revokeAllowance' }),
    gasLimit: GAS_LIMITS.allowance,
  };
}

export function rotateKeyParams(vault, newPublicKey) {
  return {
    vault,
    target: vault,
    data: encodeFunctionData({ abi: vaultAbi, functionName: 'rotateOwnerKey', args: [newPublicKey] }),
    gasLimit: GAS_LIMITS.rotate,
  };
}

// ------------------------------------------------------------------ vault lifecycle

async function sendAndWait(walletClient, publicClient, request) {
  const estimate = await publicClient.estimateContractGas({ ...request, account: walletClient.account });
  const hash = await walletClient.writeContract({ ...request, gas: (estimate * GAS_MARGIN_PCT) / 100n });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`transaction reverted: ${hash}`);
  return receipt;
}

export async function createVault(walletClient, publicClient, { factory, publicKey, salt = `0x${'00'.repeat(32)}`, verifier = zeroAddress }) {
  const args = [publicKey, salt, verifier];
  const vault = await publicClient.readContract({ address: factory, abi: factoryAbi, functionName: 'predictVault', args });
  const code = await publicClient.getCode({ address: vault });
  if (code && code !== '0x') return { vault, created: false };
  const receipt = await sendAndWait(walletClient, publicClient, { address: factory, abi: factoryAbi, functionName: 'createVault', args });
  return { vault, created: true, receipt };
}

/** Stores the expanded owner key in the verifier (~25M gas, once per key). */
export async function registerOwnerKey(walletClient, publicClient, vault) {
  if (await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'isOwnerKeyRegistered' })) {
    return { registered: false };
  }
  const receipt = await sendAndWait(walletClient, publicClient, { address: vault, abi: vaultAbi, functionName: 'registerOwnerKey' });
  return { registered: true, receipt };
}

/** Registers any public key (e.g. the next key before a rotation). */
export async function registerPublicKey(walletClient, publicClient, verifier, publicKey) {
  if (await publicClient.readContract({ address: verifier, abi: verifierAbi, functionName: 'isRegistered', args: [keccak256(publicKey)] })) {
    return { registered: false };
  }
  const receipt = await sendAndWait(walletClient, publicClient, { address: verifier, abi: verifierAbi, functionName: 'register', args: [publicKey] });
  return { registered: true, receipt };
}

/** Sends ETH from the gas account to the vault, refusing to exceed the mainnet beta cap. */
export async function fundVault(walletClient, publicClient, vault, amountWei) {
  const chainId = await publicClient.getChainId();
  if (isMainnetBeta(chainId)) {
    const balance = await publicClient.getBalance({ address: vault });
    if (balance + amountWei > MAINNET_BETA_CAP_WEI) throw new Error('mainnet beta: a vault may hold at most 0.05 ETH');
  }
  const hash = await walletClient.sendTransaction({ to: vault, value: amountWei });
  return publicClient.waitForTransactionReceipt({ hash });
}

export async function vaultInfo(publicClient, vault, tokens = []) {
  const read = (functionName, args) => publicClient.readContract({ address: vault, abi: vaultAbi, functionName, args });
  const [nonce, ownerKeyId, registered, verifier, [allowance, remainingToday], eth] = await Promise.all([
    read('nonce'),
    read('ownerKeyId'),
    read('isOwnerKeyRegistered'),
    read('verifier'),
    read('allowance'),
    publicClient.getBalance({ address: vault }),
  ]);
  const tokenBalances = {};
  for (const t of tokens) {
    tokenBalances[t] = await publicClient.readContract({ address: t, abi: erc20Abi, functionName: 'balanceOf', args: [vault] });
  }
  return { vault, nonce, ownerKeyId, registered, verifier, eth, tokenBalances, allowance, remainingToday };
}

// ------------------------------------------------------------------ JSON & errors

/** Signed actions travel to relayers as JSON (bigints as decimal strings). */
export function actionToJson(a) {
  return JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
}

export function actionFromJson(text) {
  const a = typeof text === 'string' ? JSON.parse(text) : text;
  for (const k of ['nonce', 'value', 'gasLimit', 'deadline']) a[k] = BigInt(a[k]);
  a.chainId = Number(a.chainId);
  return a;
}

/** Turns viem errors into one readable line (custom error name when the contract reverted). */
export function explainError(e) {
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? revert.reason ?? 'reverted';
      const args = revert.data?.args?.length ? `(${revert.data.args.join(', ')})` : '';
      return `contract reverted: ${name}${args}`;
    }
    return e.shortMessage;
  }
  return e?.message ?? String(e);
}
