import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const wallets = sqliteTable("wallets", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  privateKeyEnv: text("private_key_env"),
  automationEnabled: integer("automation_enabled", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("pending"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  pollIntervalSeconds: integer("poll_interval_seconds").notNull().default(30),
  gasReserveTfil: text("gas_reserve_tfil").notNull().default("0.05"),
  webhookId: text("webhook_id"),
  activePolicyId: text("active_policy_id"),
  guardState: text("guard_state").notNull().default("allowed"),
  guardReason: text("guard_reason"),
  guardUpdatedAt: integer("guard_updated_at"),
  lastObservedAt: integer("last_observed_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [uniqueIndex("wallet_address_unique").on(table.address)]);

export const snapshots = sqliteTable("snapshots", {
  id: text("id").primaryKey(),
  walletId: text("wallet_id").notNull(),
  observedAt: integer("observed_at").notNull(),
  status: text("status").notNull(),
  error: text("error"),
  funds: text("funds").notNull(),
  availableFunds: text("available_funds").notNull(),
  debt: text("debt").notNull(),
  lockupRatePerEpoch: text("lockup_rate_per_epoch").notNull(),
  lockupRatePerMonth: text("lockup_rate_per_month").notNull(),
  totalLockup: text("total_lockup").notNull(),
  totalFixedLockup: text("total_fixed_lockup").notNull(),
  totalRateBasedLockup: text("total_rate_based_lockup").notNull(),
  runwayInEpochs: text("runway_in_epochs").notNull(),
  grossCoverageInEpochs: text("gross_coverage_in_epochs").notNull(),
  runwayInfinite: integer("runway_infinite", { mode: "boolean" }).notNull().default(false),
  walletUsdfc: text("wallet_usdfc").notNull(),
  walletTfil: text("wallet_tfil").notNull(),
  epoch: text("epoch").notNull(),
});

export const policies = sqliteTable("policies", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  sourceTemplate: text("source_template"),
  currentVersion: integer("current_version").notNull().default(1),
  definitionJson: text("definition_json").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const policyVersions = sqliteTable("policy_versions", {
  id: text("id").primaryKey(),
  policyId: text("policy_id").notNull(),
  version: integer("version").notNull(),
  definitionJson: text("definition_json").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [uniqueIndex("policy_version_unique").on(table.policyId, table.version)]);

export const webhooks = sqliteTable("webhooks", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  secretEnv: text("secret_env").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  walletId: text("wallet_id"),
  snapshotId: text("snapshot_id"),
  type: text("type").notNull(),
  severity: text("severity").notNull(),
  message: text("message").notNull(),
  detailsJson: text("details_json"),
  createdAt: integer("created_at").notNull(),
});

export const actions = sqliteTable("actions", {
  id: text("id").primaryKey(),
  walletId: text("wallet_id").notNull(),
  snapshotId: text("snapshot_id"),
  ruleId: text("rule_id"),
  type: text("type").notNull(),
  status: text("status").notNull(),
  idempotencyKey: text("idempotency_key"),
  amount: text("amount"),
  txHash: text("tx_hash"),
  error: text("error"),
  detailsJson: text("details_json"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [uniqueIndex("action_idempotency_unique").on(table.idempotencyKey)]);

export const ruleStates = sqliteTable("rule_states", {
  walletId: text("wallet_id").notNull(),
  policyId: text("policy_id").notNull(),
  policyVersion: integer("policy_version").notNull(),
  ruleId: text("rule_id").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(false),
  consecutiveHits: integer("consecutive_hits").notNull().default(0),
  recoveryHits: integer("recovery_hits").notNull().default(0),
  lastExecutedAt: integer("last_executed_at"),
  lastNotifiedAt: integer("last_notified_at"),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [uniqueIndex("rule_state_unique").on(table.walletId, table.policyId, table.policyVersion, table.ruleId)]);
