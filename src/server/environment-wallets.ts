import { getAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { config } from "./config.js";
import { appendEvent, createWallet, listWallets, updateWallet, type WalletRow } from "./repository.js";

const WALLET_KEY_PATTERN = /^CALIBRATION_WALLET_([A-Z0-9_]+)_PRIVATE_KEY$/;
const PRIVATE_KEY_PATTERN = /^0x[0-9a-fA-F]{64}$/;

export type EnvironmentWalletCandidate =
  | { valid: true; reference: string; alias: string; address: string }
  | { valid: false; reference: string; error: string };

export type EnvironmentWalletSyncResult = {
  imported: WalletRow[];
  linked: WalletRow[];
  unchanged: WalletRow[];
  rejected: Array<{ reference: string; error: string }>;
};

function walletName(alias: string): string {
  const words = alias.toLowerCase().split("_").filter(Boolean);
  const title = words.map((word) => word[0]?.toUpperCase() + word.slice(1)).join(" ");
  return `${title || "Calibration"} · ENV`;
}

export function discoverEnvironmentWallets(
  environment: Record<string, string | undefined> = process.env,
): EnvironmentWalletCandidate[] {
  return Object.entries(environment)
    .filter(([reference]) => WALLET_KEY_PATTERN.test(reference))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([reference, rawValue]) => {
      const match = reference.match(WALLET_KEY_PATTERN)!;
      const value = rawValue?.trim() ?? "";
      if (!PRIVATE_KEY_PATTERN.test(value)) {
        return { valid: false as const, reference, error: "Environment variable is not a valid 32-byte 0x private key" };
      }
      try {
        const address = getAddress(privateKeyToAccount(value as Hex).address);
        return { valid: true as const, reference, alias: match[1], address };
      } catch {
        return { valid: false as const, reference, error: "Private key could not be converted to a Calibration EVM account" };
      }
    });
}

export function syncEnvironmentWallets(
  environment: Record<string, string | undefined> = process.env,
): EnvironmentWalletSyncResult {
  const result: EnvironmentWalletSyncResult = { imported: [], linked: [], unchanged: [], rejected: [] };
  const wallets = listWallets();

  for (const candidate of discoverEnvironmentWallets(environment)) {
    if (!candidate.valid) {
      result.rejected.push({ reference: candidate.reference, error: candidate.error });
      appendEvent({
        type: "wallet.env_import_rejected",
        severity: "critical",
        message: `Rejected local wallet reference ${candidate.reference}`,
        details: { reference: candidate.reference, error: candidate.error },
      });
      continue;
    }

    const referencedWallet = wallets.find((wallet) => wallet.private_key_env === candidate.reference);
    if (referencedWallet && referencedWallet.address.toLowerCase() !== candidate.address.toLowerCase()) {
      const error = "The configured private key now derives a different address; refusing to change the expected wallet address";
      result.rejected.push({ reference: candidate.reference, error });
      appendEvent({
        walletId: referencedWallet.id,
        type: "wallet.env_address_mismatch",
        severity: "critical",
        message: `Local wallet reference ${candidate.reference} no longer matches ${referencedWallet.address}`,
        details: { reference: candidate.reference, expectedAddress: referencedWallet.address, derivedAddress: candidate.address },
      });
      continue;
    }

    const existing = wallets.find((wallet) => wallet.address.toLowerCase() === candidate.address.toLowerCase());
    if (existing) {
      if (!existing.private_key_env) {
        const linked = updateWallet(existing.id, { privateKeyEnv: candidate.reference })!;
        result.linked.push(linked);
        appendEvent({
          walletId: linked.id,
          type: "wallet.env_linked",
          severity: "info",
          message: `Linked ${candidate.reference} to existing wallet ${linked.name}`,
          details: { reference: candidate.reference, address: candidate.address },
        });
      } else if (existing.private_key_env === candidate.reference) {
        result.unchanged.push(existing);
      } else {
        const error = `Address is already linked to ${existing.private_key_env}`;
        result.rejected.push({ reference: candidate.reference, error });
        appendEvent({
          walletId: existing.id,
          type: "wallet.env_duplicate_reference",
          severity: "warning",
          message: `Skipped duplicate local wallet reference ${candidate.reference}`,
          details: { reference: candidate.reference, address: candidate.address },
        });
      }
      continue;
    }

    const imported = createWallet({
      name: walletName(candidate.alias),
      address: candidate.address,
      privateKeyEnv: candidate.reference,
      pollIntervalSeconds: config.pollIntervalSeconds,
      gasReserveTfil: "0.05",
    });
    wallets.push(imported);
    result.imported.push(imported);
    appendEvent({
      walletId: imported.id,
      type: "wallet.env_imported",
      severity: "info",
      message: `Imported local Calibration wallet ${imported.name} in dry-run mode`,
      details: { reference: candidate.reference, address: candidate.address, automationEnabled: false },
    });
  }

  return result;
}
