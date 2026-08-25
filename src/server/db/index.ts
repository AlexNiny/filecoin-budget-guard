import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { config } from "../config.js";
import * as schema from "./schema.js";

mkdirSync(dirname(config.databasePath), { recursive: true });

export const sqlite = new BetterSqlite3(config.databasePath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
sqlite.pragma("busy_timeout = 5000");

export const db = drizzle(sqlite, { schema });

export function migrateDatabase() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL UNIQUE,
      private_key_env TEXT,
      automation_enabled INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      poll_interval_seconds INTEGER NOT NULL DEFAULT 30,
      gas_reserve_tfil TEXT NOT NULL DEFAULT '0.05',
      webhook_id TEXT,
      active_policy_id TEXT,
      guard_state TEXT NOT NULL DEFAULT 'allowed',
      guard_reason TEXT,
      guard_updated_at INTEGER,
      last_observed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS snapshots (
      id TEXT PRIMARY KEY,
      wallet_id TEXT NOT NULL,
      observed_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      error TEXT,
      funds TEXT NOT NULL,
      available_funds TEXT NOT NULL,
      debt TEXT NOT NULL,
      lockup_rate_per_epoch TEXT NOT NULL,
      lockup_rate_per_month TEXT NOT NULL,
      total_lockup TEXT NOT NULL,
      total_fixed_lockup TEXT NOT NULL,
      total_rate_based_lockup TEXT NOT NULL,
      runway_in_epochs TEXT NOT NULL,
      gross_coverage_in_epochs TEXT NOT NULL,
      runway_infinite INTEGER NOT NULL DEFAULT 0,
      wallet_usdfc TEXT NOT NULL,
      wallet_tfil TEXT NOT NULL,
      epoch TEXT NOT NULL,
      FOREIGN KEY(wallet_id) REFERENCES wallets(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS snapshot_wallet_time_idx ON snapshots(wallet_id, observed_at DESC);
    CREATE TABLE IF NOT EXISTS policies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      source_template TEXT,
      current_version INTEGER NOT NULL DEFAULT 1,
      definition_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS policy_versions (
      id TEXT PRIMARY KEY,
      policy_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      definition_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(policy_id, version),
      FOREIGN KEY(policy_id) REFERENCES policies(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS webhooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      secret_env TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      wallet_id TEXT,
      snapshot_id TEXT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL,
      message TEXT NOT NULL,
      details_json TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(wallet_id) REFERENCES wallets(id) ON DELETE SET NULL,
      FOREIGN KEY(snapshot_id) REFERENCES snapshots(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS events_time_idx ON events(created_at DESC);
    CREATE TABLE IF NOT EXISTS actions (
      id TEXT PRIMARY KEY,
      wallet_id TEXT NOT NULL,
      snapshot_id TEXT,
      rule_id TEXT,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      amount TEXT,
      tx_hash TEXT,
      error TEXT,
      details_json TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
      FOREIGN KEY(snapshot_id) REFERENCES snapshots(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS actions_wallet_time_idx ON actions(wallet_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS rule_states (
      wallet_id TEXT NOT NULL,
      policy_id TEXT NOT NULL,
      policy_version INTEGER NOT NULL,
      rule_id TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 0,
      consecutive_hits INTEGER NOT NULL DEFAULT 0,
      recovery_hits INTEGER NOT NULL DEFAULT 0,
      last_executed_at INTEGER,
      last_notified_at INTEGER,
      updated_at INTEGER NOT NULL,
      UNIQUE(wallet_id, policy_id, policy_version, rule_id),
      FOREIGN KEY(wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
      FOREIGN KEY(policy_id) REFERENCES policies(id) ON DELETE CASCADE
    );
  `);
}

export function closeDatabase() {
  sqlite.close();
}
