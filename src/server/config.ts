import { existsSync } from "node:fs";
import { resolve } from "node:path";

if (existsSync(resolve(process.cwd(), ".env"))) {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
}

export const CALIBRATION_CHAIN_ID = 314_159;
export const DEFAULT_RPC_URL = "https://api.calibration.node.glif.io/rpc/v1";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  host: process.env.HOST ?? "127.0.0.1",
  port: positiveInteger(process.env.PORT, 8787),
  databasePath: resolve(process.cwd(), process.env.DATABASE_PATH ?? "data/budget-guard.sqlite"),
  rpcUrl: process.env.CALIBRATION_RPC_URL ?? DEFAULT_RPC_URL,
  chainId: positiveInteger(process.env.FILECOIN_CHAIN_ID, CALIBRATION_CHAIN_ID),
  pollIntervalSeconds: positiveInteger(process.env.POLL_INTERVAL_SECONDS, 30),
  snapshotRetentionDays: positiveInteger(process.env.SNAPSHOT_RETENTION_DAYS, 90),
  guardMaxSnapshotAgeSeconds: positiveInteger(process.env.GUARD_MAX_SNAPSHOT_AGE_SECONDS, 90),
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH ?? "",
  sessionSecret: process.env.SESSION_SECRET ?? "development-session-secret-change-me",
  guardToken: process.env.GUARD_TOKEN ?? "development-guard-token-change-me",
  nodeEnv: process.env.NODE_ENV ?? "development",
};

if (config.chainId !== CALIBRATION_CHAIN_ID) {
  throw new Error(`Only Filecoin Calibration chain ID ${CALIBRATION_CHAIN_ID} is supported`);
}

export function resolveSecret(reference: string | null | undefined): string | undefined {
  if (!reference || !/^[A-Z][A-Z0-9_]*$/.test(reference)) return undefined;
  const value = process.env[reference];
  return value?.trim() || undefined;
}

export function secretStatus(reference: string | null | undefined) {
  return {
    reference: reference ?? null,
    configured: Boolean(resolveSecret(reference)),
  };
}
