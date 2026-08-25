import { Synapse } from "@filoz/synapse-sdk";
import { calibration } from "@filoz/synapse-core/chains";
import { createPublicClient, getAddress, http, isAddress, type Address, type Hash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { MAX_UINT256 } from "../shared/amount.js";
import { config, resolveSecret } from "./config.js";
import type { SnapshotInput, WalletRow } from "./repository.js";

const transport = http(config.rpcUrl, { timeout: 15_000, retryCount: 2 });
export const publicClient = createPublicClient({ chain: calibration, transport });

export function normalizeAddress(value: string): Address {
  if (!isAddress(value)) throw new Error("Invalid Filecoin EVM address");
  return getAddress(value);
}

export function validatePrivateKeyReference(address: string, reference?: string | null): { configured: boolean; matches: boolean | null } {
  const secret = resolveSecret(reference);
  if (!secret) return { configured: false, matches: null };
  if (!/^0x[0-9a-fA-F]{64}$/.test(secret)) throw new Error(`Environment variable ${reference} is not a valid private key`);
  const derived = privateKeyToAccount(secret as Hex).address;
  return { configured: true, matches: getAddress(derived) === getAddress(address) };
}

function readSynapse(address: Address) {
  return Synapse.create({
    account: address,
    chain: calibration,
    transport,
    source: "filecoin-budget-guard",
  });
}

function signingSynapse(wallet: WalletRow) {
  const privateKey = resolveSecret(wallet.private_key_env);
  if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
    throw new Error(`Private key reference ${wallet.private_key_env ?? "(missing)"} cannot be resolved`);
  }
  const account = privateKeyToAccount(privateKey as Hex);
  if (getAddress(account.address) !== getAddress(wallet.address)) {
    throw new Error("Configured private key does not match the expected wallet address");
  }
  return Synapse.create({ account, chain: calibration, transport, source: "filecoin-budget-guard" });
}

export async function collectAccount(wallet: WalletRow): Promise<SnapshotInput> {
  const chainId = await publicClient.getChainId();
  if (chainId !== config.chainId) throw new Error(`RPC chain ID ${chainId} is not Calibration ${config.chainId}`);
  const address = normalizeAddress(wallet.address);
  const synapse = readSynapse(address);
  const [summary, walletUsdfc, walletTfil] = await Promise.all([
    synapse.payments.accountSummary(),
    synapse.payments.walletBalance({ token: "USDFC" }),
    publicClient.getBalance({ address }),
  ]);
  const infinite = summary.lockupRatePerEpoch === 0n || summary.runwayInEpochs >= MAX_UINT256;
  return {
    observed_at: Date.now(),
    status: "ok",
    error: null,
    funds: summary.funds.toString(),
    available_funds: summary.availableFunds.toString(),
    debt: summary.debt.toString(),
    lockup_rate_per_epoch: summary.lockupRatePerEpoch.toString(),
    lockup_rate_per_month: summary.lockupRatePerMonth.toString(),
    total_lockup: summary.totalLockup.toString(),
    total_fixed_lockup: summary.totalFixedLockup.toString(),
    total_rate_based_lockup: summary.totalRateBasedLockup.toString(),
    runway_in_epochs: (infinite ? MAX_UINT256 : summary.runwayInEpochs).toString(),
    gross_coverage_in_epochs: (summary.lockupRatePerEpoch === 0n ? MAX_UINT256 : summary.grossCoverageInEpochs).toString(),
    runway_infinite: infinite ? 1 : 0,
    wallet_usdfc: walletUsdfc.toString(),
    wallet_tfil: walletTfil.toString(),
    epoch: summary.epoch.toString(),
  };
}

export async function submitTopUp(wallet: WalletRow, amount: bigint): Promise<Hash> {
  const synapse = signingSynapse(wallet);
  return synapse.payments.depositWithPermit({ amount, token: "USDFC" });
}

export async function waitForTopUp(hash: Hash) {
  return publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 180_000 });
}

export async function findReceipt(hash: Hash) {
  try {
    return await publicClient.getTransactionReceipt({ hash });
  } catch (error) {
    if (error instanceof Error && /not found|could not be found/i.test(error.message)) return null;
    throw error;
  }
}

export function explorerAddress(address: string) {
  return `https://calibration.filfox.info/en/address/${address}`;
}

export function explorerTransaction(hash: string) {
  return `https://calibration.filfox.info/en/tx/${hash}`;
}
