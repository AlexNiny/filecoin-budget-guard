import { nanoid } from "nanoid";
import { sqlite } from "./db/index.js";

export type WalletRow = {
  id: string;
  name: string;
  address: string;
  private_key_env: string | null;
  automation_enabled: number;
  status: string;
  consecutive_failures: number;
  poll_interval_seconds: number;
  gas_reserve_tfil: string;
  webhook_id: string | null;
  active_policy_id: string | null;
  guard_state: "allowed" | "blocked";
  guard_reason: string | null;
  guard_updated_at: number | null;
  last_observed_at: number | null;
  created_at: number;
  updated_at: number;
};

export type SnapshotRow = {
  id: string;
  wallet_id: string;
  observed_at: number;
  status: string;
  error: string | null;
  funds: string;
  available_funds: string;
  debt: string;
  lockup_rate_per_epoch: string;
  lockup_rate_per_month: string;
  total_lockup: string;
  total_fixed_lockup: string;
  total_rate_based_lockup: string;
  runway_in_epochs: string;
  gross_coverage_in_epochs: string;
  runway_infinite: number;
  wallet_usdfc: string;
  wallet_tfil: string;
  epoch: string;
};

export type SnapshotInput = Omit<SnapshotRow, "id" | "wallet_id">;

export function listWallets(): WalletRow[] {
  return sqlite.prepare("SELECT * FROM wallets ORDER BY created_at ASC").all() as WalletRow[];
}

export function getWallet(id: string): WalletRow | undefined {
  return sqlite.prepare("SELECT * FROM wallets WHERE id = ?").get(id) as WalletRow | undefined;
}

export function createWallet(input: {
  name: string;
  address: string;
  privateKeyEnv?: string | null;
  pollIntervalSeconds: number;
  gasReserveTfil: string;
  webhookId?: string | null;
  activePolicyId?: string | null;
}): WalletRow {
  const now = Date.now();
  const id = nanoid();
  sqlite.prepare(`INSERT INTO wallets
    (id, name, address, private_key_env, automation_enabled, status, consecutive_failures, poll_interval_seconds, gas_reserve_tfil, webhook_id, active_policy_id, guard_state, guard_updated_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, 0, 'pending', 0, ?, ?, ?, ?, 'allowed', ?, ?, ?)`)
    .run(id, input.name, input.address, input.privateKeyEnv ?? null, input.pollIntervalSeconds, input.gasReserveTfil, input.webhookId ?? null, input.activePolicyId ?? null, now, now, now);
  return getWallet(id)!;
}

export function updateWallet(id: string, input: Partial<{
  name: string;
  privateKeyEnv: string | null;
  automationEnabled: boolean;
  pollIntervalSeconds: number;
  gasReserveTfil: string;
  webhookId: string | null;
  activePolicyId: string | null;
}>): WalletRow | undefined {
  const map: Record<string, string> = {
    name: "name",
    privateKeyEnv: "private_key_env",
    automationEnabled: "automation_enabled",
    pollIntervalSeconds: "poll_interval_seconds",
    gasReserveTfil: "gas_reserve_tfil",
    webhookId: "webhook_id",
    activePolicyId: "active_policy_id",
  };
  const entries = Object.entries(input).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return getWallet(id);
  const sets = entries.map(([key]) => `${map[key]} = ?`);
  const values = entries.map(([key, value]) => key === "automationEnabled" ? (value ? 1 : 0) : value);
  sqlite.prepare(`UPDATE wallets SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).run(...values, Date.now(), id);
  return getWallet(id);
}

export function deleteWallet(id: string) {
  return sqlite.prepare("DELETE FROM wallets WHERE id = ?").run(id).changes > 0;
}

export function saveSnapshot(walletId: string, input: SnapshotInput): SnapshotRow {
  const id = nanoid();
  sqlite.prepare(`INSERT INTO snapshots (
    id, wallet_id, observed_at, status, error, funds, available_funds, debt,
    lockup_rate_per_epoch, lockup_rate_per_month, total_lockup, total_fixed_lockup,
    total_rate_based_lockup, runway_in_epochs, gross_coverage_in_epochs, runway_infinite,
    wallet_usdfc, wallet_tfil, epoch
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, walletId, input.observed_at, input.status, input.error, input.funds, input.available_funds, input.debt,
      input.lockup_rate_per_epoch, input.lockup_rate_per_month, input.total_lockup, input.total_fixed_lockup,
      input.total_rate_based_lockup, input.runway_in_epochs, input.gross_coverage_in_epochs, input.runway_infinite,
      input.wallet_usdfc, input.wallet_tfil, input.epoch);
  sqlite.prepare("UPDATE wallets SET last_observed_at = ?, status = 'healthy', consecutive_failures = 0, updated_at = ? WHERE id = ?")
    .run(input.observed_at, Date.now(), walletId);
  return getSnapshot(id)!;
}

export function getSnapshot(id: string): SnapshotRow | undefined {
  return sqlite.prepare("SELECT * FROM snapshots WHERE id = ?").get(id) as SnapshotRow | undefined;
}

export function latestSnapshot(walletId: string): SnapshotRow | undefined {
  return sqlite.prepare("SELECT * FROM snapshots WHERE wallet_id = ? AND status = 'ok' ORDER BY observed_at DESC LIMIT 1").get(walletId) as SnapshotRow | undefined;
}

export function listSnapshots(walletId: string, limit = 240): SnapshotRow[] {
  return sqlite.prepare("SELECT * FROM snapshots WHERE wallet_id = ? ORDER BY observed_at DESC LIMIT ?").all(walletId, limit) as SnapshotRow[];
}

export function recordFailure(walletId: string, message: string): { failures: number; degraded: boolean } {
  const wallet = getWallet(walletId);
  if (!wallet) return { failures: 0, degraded: false };
  const failures = wallet.consecutive_failures + 1;
  const degraded = failures >= 3;
  sqlite.prepare("UPDATE wallets SET consecutive_failures = ?, status = ?, updated_at = ? WHERE id = ?")
    .run(failures, degraded ? "degraded" : "error", Date.now(), walletId);
  const zero: SnapshotInput = {
    observed_at: Date.now(), status: "error", error: message,
    funds: "0", available_funds: "0", debt: "0", lockup_rate_per_epoch: "0", lockup_rate_per_month: "0",
    total_lockup: "0", total_fixed_lockup: "0", total_rate_based_lockup: "0", runway_in_epochs: "0",
    gross_coverage_in_epochs: "0", runway_infinite: 0, wallet_usdfc: "0", wallet_tfil: "0", epoch: "0",
  };
  const id = nanoid();
  sqlite.prepare(`INSERT INTO snapshots (id, wallet_id, observed_at, status, error, funds, available_funds, debt, lockup_rate_per_epoch, lockup_rate_per_month, total_lockup, total_fixed_lockup, total_rate_based_lockup, runway_in_epochs, gross_coverage_in_epochs, runway_infinite, wallet_usdfc, wallet_tfil, epoch)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, walletId, zero.observed_at, zero.status, zero.error, zero.funds, zero.available_funds, zero.debt,
      zero.lockup_rate_per_epoch, zero.lockup_rate_per_month, zero.total_lockup, zero.total_fixed_lockup,
      zero.total_rate_based_lockup, zero.runway_in_epochs, zero.gross_coverage_in_epochs, zero.runway_infinite,
      zero.wallet_usdfc, zero.wallet_tfil, zero.epoch);
  return { failures, degraded };
}

export function cleanupSnapshots(beforeMs: number) {
  return sqlite.prepare("DELETE FROM snapshots WHERE observed_at < ?").run(beforeMs).changes;
}

export function appendEvent(input: {
  walletId?: string | null;
  snapshotId?: string | null;
  type: string;
  severity: "info" | "warning" | "critical";
  message: string;
  details?: unknown;
}) {
  const id = nanoid();
  sqlite.prepare("INSERT INTO events (id, wallet_id, snapshot_id, type, severity, message, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, input.walletId ?? null, input.snapshotId ?? null, input.type, input.severity, input.message, input.details ? JSON.stringify(input.details) : null, Date.now());
  return id;
}

export function setGuard(walletId: string, state: "allowed" | "blocked", reason: string) {
  const now = Date.now();
  sqlite.prepare("UPDATE wallets SET guard_state = ?, guard_reason = ?, guard_updated_at = ?, updated_at = ? WHERE id = ?")
    .run(state, reason, now, now, walletId);
  appendEvent({ walletId, type: "guard.state_changed", severity: state === "blocked" ? "critical" : "info", message: `Guard ${state}`, details: { state, reason } });
}

export type ActionRow = {
  id: string; wallet_id: string; snapshot_id: string | null; rule_id: string | null; type: string; status: string;
  idempotency_key: string | null; amount: string | null; tx_hash: string | null; error: string | null;
  details_json: string | null; created_at: number; updated_at: number;
};

export function createAction(input: {
  walletId: string; snapshotId?: string; ruleId?: string; type: string; status: string;
  idempotencyKey?: string; amount?: string; details?: unknown;
}): ActionRow {
  const id = nanoid();
  const now = Date.now();
  sqlite.prepare(`INSERT INTO actions (id, wallet_id, snapshot_id, rule_id, type, status, idempotency_key, amount, details_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, input.walletId, input.snapshotId ?? null, input.ruleId ?? null, input.type, input.status,
      input.idempotencyKey ?? null, input.amount ?? null, input.details ? JSON.stringify(input.details) : null, now, now);
  return getAction(id)!;
}

export function getAction(id: string): ActionRow | undefined {
  return sqlite.prepare("SELECT * FROM actions WHERE id = ?").get(id) as ActionRow | undefined;
}

export function updateAction(id: string, input: Partial<{ status: string; txHash: string; error: string | null; details: unknown }>) {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (input.status !== undefined) { sets.push("status = ?"); values.push(input.status); }
  if (input.txHash !== undefined) { sets.push("tx_hash = ?"); values.push(input.txHash); }
  if (input.error !== undefined) { sets.push("error = ?"); values.push(input.error); }
  if (input.details !== undefined) { sets.push("details_json = ?"); values.push(JSON.stringify(input.details)); }
  sets.push("updated_at = ?"); values.push(Date.now(), id);
  sqlite.prepare(`UPDATE actions SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

export function pendingActions(): ActionRow[] {
  return sqlite.prepare("SELECT * FROM actions WHERE status = 'pending' ORDER BY created_at ASC").all() as ActionRow[];
}

export function dailyTopUpTotal(walletId: string, sinceMs: number): bigint {
  const rows = sqlite.prepare("SELECT amount FROM actions WHERE wallet_id = ? AND type = 'filecoinPay.topUpToRunway' AND status IN ('pending','confirmed') AND created_at >= ?")
    .all(walletId, sinceMs) as Array<{ amount: string | null }>;
  return rows.reduce((sum, row) => sum + BigInt(row.amount ?? "0"), 0n);
}

export function listEvents(limit = 100, walletId?: string) {
  const rows = walletId
    ? sqlite.prepare("SELECT * FROM events WHERE wallet_id = ? ORDER BY created_at DESC LIMIT ?").all(walletId, limit)
    : sqlite.prepare("SELECT * FROM events ORDER BY created_at DESC LIMIT ?").all(limit);
  return rows as Array<Record<string, unknown>>;
}

export function listActions(limit = 100, walletId?: string) {
  const rows = walletId
    ? sqlite.prepare("SELECT * FROM actions WHERE wallet_id = ? ORDER BY created_at DESC LIMIT ?").all(walletId, limit)
    : sqlite.prepare("SELECT * FROM actions ORDER BY created_at DESC LIMIT ?").all(limit);
  return rows as ActionRow[];
}

export type PolicyRow = {
  id: string; name: string; description: string | null; source_template: string | null;
  current_version: number; definition_json: string; created_at: number; updated_at: number;
};

export function listPolicies(): PolicyRow[] {
  return sqlite.prepare("SELECT * FROM policies ORDER BY updated_at DESC").all() as PolicyRow[];
}

export function getPolicy(id: string): PolicyRow | undefined {
  return sqlite.prepare("SELECT * FROM policies WHERE id = ?").get(id) as PolicyRow | undefined;
}

export function createPolicy(input: { name: string; description?: string; sourceTemplate?: string; definition: unknown }): PolicyRow {
  const id = nanoid();
  const now = Date.now();
  const definitionJson = JSON.stringify(input.definition);
  sqlite.transaction(() => {
    sqlite.prepare("INSERT INTO policies (id, name, description, source_template, current_version, definition_json, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)")
      .run(id, input.name, input.description ?? null, input.sourceTemplate ?? null, definitionJson, now, now);
    sqlite.prepare("INSERT INTO policy_versions (id, policy_id, version, definition_json, created_at) VALUES (?, ?, 1, ?, ?)")
      .run(nanoid(), id, definitionJson, now);
  })();
  return getPolicy(id)!;
}

export function updatePolicy(id: string, input: { name?: string; description?: string | null; definition?: unknown }): PolicyRow | undefined {
  const current = getPolicy(id);
  if (!current) return undefined;
  const nextVersion = input.definition === undefined ? current.current_version : current.current_version + 1;
  const definitionJson = input.definition === undefined ? current.definition_json : JSON.stringify(input.definition);
  const now = Date.now();
  sqlite.transaction(() => {
    sqlite.prepare("UPDATE policies SET name = ?, description = ?, current_version = ?, definition_json = ?, updated_at = ? WHERE id = ?")
      .run(input.name ?? current.name, input.description === undefined ? current.description : input.description, nextVersion, definitionJson, now, id);
    if (input.definition !== undefined) {
      sqlite.prepare("INSERT INTO policy_versions (id, policy_id, version, definition_json, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(nanoid(), id, nextVersion, definitionJson, now);
    }
  })();
  return getPolicy(id);
}

export function deletePolicy(id: string): boolean {
  sqlite.prepare("UPDATE wallets SET active_policy_id = NULL, updated_at = ? WHERE active_policy_id = ?").run(Date.now(), id);
  return sqlite.prepare("DELETE FROM policies WHERE id = ?").run(id).changes > 0;
}

export function listPolicyVersions(policyId: string) {
  return sqlite.prepare("SELECT * FROM policy_versions WHERE policy_id = ? ORDER BY version DESC").all(policyId) as Array<Record<string, unknown>>;
}

export type WebhookRow = { id: string; name: string; secret_env: string; enabled: number; created_at: number; updated_at: number };

export function listWebhooks(): WebhookRow[] {
  return sqlite.prepare("SELECT * FROM webhooks ORDER BY created_at ASC").all() as WebhookRow[];
}

export function getWebhook(id: string): WebhookRow | undefined {
  return sqlite.prepare("SELECT * FROM webhooks WHERE id = ?").get(id) as WebhookRow | undefined;
}

export function createWebhook(input: { name: string; secretEnv: string; enabled: boolean }): WebhookRow {
  const id = nanoid();
  const now = Date.now();
  sqlite.prepare("INSERT INTO webhooks (id, name, secret_env, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, input.name, input.secretEnv, input.enabled ? 1 : 0, now, now);
  return getWebhook(id)!;
}

export function updateWebhook(id: string, input: Partial<{ name: string; secretEnv: string; enabled: boolean }>): WebhookRow | undefined {
  const current = getWebhook(id);
  if (!current) return undefined;
  sqlite.prepare("UPDATE webhooks SET name = ?, secret_env = ?, enabled = ?, updated_at = ? WHERE id = ?")
    .run(input.name ?? current.name, input.secretEnv ?? current.secret_env, input.enabled === undefined ? current.enabled : input.enabled ? 1 : 0, Date.now(), id);
  return getWebhook(id);
}

export function deleteWebhook(id: string): boolean {
  sqlite.prepare("UPDATE wallets SET webhook_id = NULL, updated_at = ? WHERE webhook_id = ?").run(Date.now(), id);
  return sqlite.prepare("DELETE FROM webhooks WHERE id = ?").run(id).changes > 0;
}

export type RuleStateRow = {
  wallet_id: string; policy_id: string; policy_version: number; rule_id: string; active: number;
  consecutive_hits: number; recovery_hits: number; last_executed_at: number | null; last_notified_at: number | null; updated_at: number;
};

export function getRuleState(walletId: string, policyId: string, version: number, ruleId: string): RuleStateRow {
  const current = sqlite.prepare("SELECT * FROM rule_states WHERE wallet_id = ? AND policy_id = ? AND policy_version = ? AND rule_id = ?")
    .get(walletId, policyId, version, ruleId) as RuleStateRow | undefined;
  if (current) return current;
  const now = Date.now();
  sqlite.prepare("INSERT INTO rule_states (wallet_id, policy_id, policy_version, rule_id, active, consecutive_hits, recovery_hits, updated_at) VALUES (?, ?, ?, ?, 0, 0, 0, ?)")
    .run(walletId, policyId, version, ruleId, now);
  return sqlite.prepare("SELECT * FROM rule_states WHERE wallet_id = ? AND policy_id = ? AND policy_version = ? AND rule_id = ?")
    .get(walletId, policyId, version, ruleId) as RuleStateRow;
}

export function updateRuleState(state: RuleStateRow) {
  sqlite.prepare(`UPDATE rule_states SET active = ?, consecutive_hits = ?, recovery_hits = ?, last_executed_at = ?, last_notified_at = ?, updated_at = ?
    WHERE wallet_id = ? AND policy_id = ? AND policy_version = ? AND rule_id = ?`)
    .run(state.active, state.consecutive_hits, state.recovery_hits, state.last_executed_at, state.last_notified_at, Date.now(),
      state.wallet_id, state.policy_id, state.policy_version, state.rule_id);
}
