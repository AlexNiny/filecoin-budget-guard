import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import bcrypt from "bcryptjs";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { z, ZodError } from "zod";
import { EPOCHS_PER_DAY, epochsToDaysWad, formatDecimal, MAX_UINT256, parseDecimal } from "../shared/amount.js";
import { policySchema } from "../shared/policy.js";
import { getTemplate, templates } from "../shared/templates.js";
import { config, secretStatus } from "./config.js";
import { migrateDatabase, sqlite } from "./db/index.js";
import { explorerAddress, explorerTransaction, normalizeAddress, validatePrivateKeyReference } from "./filecoin.js";
import { sendDiscord } from "./notifier.js";
import { simulatePolicy } from "./policy-engine.js";
import {
  appendEvent,
  createPolicy,
  createWallet,
  createWebhook,
  deletePolicy,
  deleteWallet,
  deleteWebhook,
  getPolicy,
  getWallet,
  getWebhook,
  latestSnapshot,
  listActions,
  listEvents,
  listPolicies,
  listPolicyVersions,
  listSnapshots,
  listWallets,
  listWebhooks,
  updatePolicy,
  updateWallet,
  updateWebhook,
  type PolicyRow,
  type SnapshotRow,
  type WalletRow,
  type WebhookRow,
} from "./repository.js";
import { MonitorScheduler } from "./scheduler.js";
import { syncEnvironmentWallets } from "./environment-wallets.js";

const walletInput = z.object({
  name: z.string().trim().min(1).max(80),
  address: z.string().trim(),
  privateKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*$/).nullable().optional(),
  pollIntervalSeconds: z.number().int().min(10).max(3_600).default(config.pollIntervalSeconds),
  gasReserveTfil: z.string().regex(/^\d+(\.\d+)?$/).default("0.05"),
  webhookId: z.string().nullable().optional(),
  activePolicyId: z.string().nullable().optional(),
});

const walletUpdate = walletInput.omit({ address: true }).partial().extend({ automationEnabled: z.boolean().optional() });
const webhookInput = z.object({
  name: z.string().trim().min(1).max(80),
  secretEnv: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  enabled: z.boolean().default(true),
});
const policyInput = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(500).optional(),
  definition: policySchema,
});

function signSession(expiresAt: number) {
  const body = String(expiresAt);
  const signature = createHmac("sha256", config.sessionSecret).update(body).digest("hex");
  return `${body}.${signature}`;
}

function validSession(value?: string) {
  if (!value) return false;
  const [expires, signature] = value.split(".");
  if (!expires || !signature || Number(expires) < Date.now()) return false;
  const expected = createHmac("sha256", config.sessionSecret).update(expires).digest("hex");
  if (signature.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function camelEvent(row: Record<string, unknown>) {
  return {
    id: row.id,
    walletId: row.wallet_id,
    snapshotId: row.snapshot_id,
    type: row.type,
    severity: row.severity,
    message: row.message,
    details: row.details_json ? JSON.parse(String(row.details_json)) : null,
    createdAt: row.created_at,
  };
}

function serializeAction(action: ReturnType<typeof listActions>[number]) {
  return {
    ...action,
    details_json: undefined,
    details: action.details_json ? JSON.parse(action.details_json) : null,
    explorerUrl: action.tx_hash ? explorerTransaction(action.tx_hash) : null,
  };
}

function serializeSnapshot(snapshot: SnapshotRow | undefined) {
  if (!snapshot) return null;
  const runwayEpochs = BigInt(snapshot.runway_in_epochs);
  const coverageEpochs = BigInt(snapshot.gross_coverage_in_epochs);
  return {
    id: snapshot.id,
    walletId: snapshot.wallet_id,
    observedAt: snapshot.observed_at,
    status: snapshot.status,
    error: snapshot.error,
    funds: snapshot.funds,
    availableFunds: snapshot.available_funds,
    debt: snapshot.debt,
    lockupRatePerEpoch: snapshot.lockup_rate_per_epoch,
    lockupRatePerMonth: snapshot.lockup_rate_per_month,
    totalLockup: snapshot.total_lockup,
    totalFixedLockup: snapshot.total_fixed_lockup,
    totalRateBasedLockup: snapshot.total_rate_based_lockup,
    runwayInEpochs: snapshot.runway_in_epochs,
    grossCoverageInEpochs: snapshot.gross_coverage_in_epochs,
    runwayInfinite: Boolean(snapshot.runway_infinite),
    runwayDays: runwayEpochs >= MAX_UINT256 ? "infinite" : formatDecimal(epochsToDaysWad(runwayEpochs), 18, 2),
    grossCoverageDays: coverageEpochs >= MAX_UINT256 ? "infinite" : formatDecimal(epochsToDaysWad(coverageEpochs), 18, 2),
    walletUsdfc: snapshot.wallet_usdfc,
    walletTfil: snapshot.wallet_tfil,
    epoch: snapshot.epoch,
    display: {
      funds: formatDecimal(BigInt(snapshot.funds), 18, 4),
      availableFunds: formatDecimal(BigInt(snapshot.available_funds), 18, 4),
      debt: formatDecimal(BigInt(snapshot.debt), 18, 4),
      monthlyRate: formatDecimal(BigInt(snapshot.lockup_rate_per_month), 18, 4),
      walletUsdfc: formatDecimal(BigInt(snapshot.wallet_usdfc), 18, 4),
      walletTfil: formatDecimal(BigInt(snapshot.wallet_tfil), 18, 4),
    },
  };
}

function serializeWallet(wallet: WalletRow, includeHistory = false) {
  const snapshot = latestSnapshot(wallet.id);
  let keyStatus: ReturnType<typeof validatePrivateKeyReference>;
  try { keyStatus = validatePrivateKeyReference(wallet.address, wallet.private_key_env); }
  catch { keyStatus = { configured: true, matches: false }; }
  return {
    id: wallet.id,
    name: wallet.name,
    address: wallet.address,
    chainId: config.chainId,
    privateKey: { reference: wallet.private_key_env, ...keyStatus },
    automationEnabled: Boolean(wallet.automation_enabled),
    status: wallet.status,
    consecutiveFailures: wallet.consecutive_failures,
    pollIntervalSeconds: wallet.poll_interval_seconds,
    gasReserveTfil: wallet.gas_reserve_tfil,
    webhookId: wallet.webhook_id,
    activePolicyId: wallet.active_policy_id,
    guard: { state: wallet.guard_state, reason: wallet.guard_reason, updatedAt: wallet.guard_updated_at },
    lastObservedAt: wallet.last_observed_at,
    explorerUrl: explorerAddress(wallet.address),
    latestSnapshot: serializeSnapshot(snapshot),
    ...(includeHistory ? { snapshots: listSnapshots(wallet.id).map(serializeSnapshot) } : {}),
    createdAt: wallet.created_at,
    updatedAt: wallet.updated_at,
  };
}

function serializePolicy(row: PolicyRow) {
  return {
    id: row.id, name: row.name, description: row.description, sourceTemplate: row.source_template,
    currentVersion: row.current_version, definition: JSON.parse(row.definition_json), createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function serializeWebhook(row: WebhookRow) {
  return { id: row.id, name: row.name, enabled: Boolean(row.enabled), secret: secretStatus(row.secret_env), createdAt: row.created_at, updatedAt: row.updated_at };
}

function guardAuthorized(request: FastifyRequest) {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return false;
  const supplied = header.slice(7);
  if (supplied.length !== config.guardToken.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(config.guardToken));
}

export async function buildApp(scheduler = new MonitorScheduler()) {
  migrateDatabase();
  if (config.autoImportEnvWallets) syncEnvironmentWallets();
  const app = Fastify({ logger: { level: config.nodeEnv === "test" ? "silent" : "info" }, trustProxy: false });
  await app.register(cookie);
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) return reply.status(400).send({ error: "validation_error", issues: error.issues });
    const requestError = error as { code?: string; statusCode?: number; message?: string };
    if (requestError.code?.startsWith("SQLITE_CONSTRAINT")) return reply.status(409).send({ error: "conflict", message: requestError.message ?? "Database constraint failed" });
    app.log.error(error);
    return reply.status(requestError.statusCode ?? 500).send({ error: "request_failed", message: requestError.message ?? "Unknown request error" });
  });

  app.addHook("onRequest", async (request, reply) => {
    const url = request.url.split("?")[0];
    if (!url.startsWith("/api/v1/")) return;
    if (url === "/api/v1/auth/login" || url === "/api/v1/health") return;
    if (url.startsWith("/api/v1/guard/")) {
      if (!guardAuthorized(request)) return reply.status(401).send({ error: "invalid_guard_token" });
      return;
    }
    if (!validSession(request.cookies.fbg_session)) return reply.status(401).send({ error: "authentication_required" });
  });

  app.post("/api/v1/auth/login", { config: { rateLimit: { max: 8, timeWindow: "1 minute" } } }, async (request, reply) => {
    const { password } = z.object({ password: z.string().min(1).max(500) }).parse(request.body);
    const developmentFallback = config.nodeEnv !== "production" && !config.adminPasswordHash && password === "admin";
    const valid = developmentFallback || (config.adminPasswordHash ? await bcrypt.compare(password, config.adminPasswordHash) : false);
    if (!valid) return reply.status(401).send({ error: "invalid_credentials" });
    const expiresAt = Date.now() + 12 * 60 * 60 * 1_000;
    reply.setCookie("fbg_session", signSession(expiresAt), { path: "/", httpOnly: true, sameSite: "strict", secure: config.nodeEnv === "production", expires: new Date(expiresAt) });
    appendEvent({ type: "auth.login", severity: "info", message: "Administrator signed in" });
    return { authenticated: true, expiresAt };
  });
  app.post("/api/v1/auth/logout", async (_request, reply) => {
    reply.clearCookie("fbg_session", { path: "/" });
    return { authenticated: false };
  });
  app.get("/api/v1/auth/me", async () => ({ authenticated: true }));

  app.get("/api/v1/health", async () => ({ status: "ok", chainId: config.chainId, network: "calibration", scheduler: scheduler.health() }));

  app.get("/api/v1/wallets", async () => ({ wallets: listWallets().map((wallet) => serializeWallet(wallet)) }));
  app.post("/api/v1/wallets", async (request, reply) => {
    const input = walletInput.parse(request.body);
    const address = normalizeAddress(input.address);
    const key = validatePrivateKeyReference(address, input.privateKeyEnv);
    if (key.configured && key.matches === false) return reply.status(400).send({ error: "private_key_mismatch" });
    if (input.webhookId && !getWebhook(input.webhookId)) return reply.status(400).send({ error: "webhook_not_found" });
    if (input.activePolicyId && !getPolicy(input.activePolicyId)) return reply.status(400).send({ error: "policy_not_found" });
    const wallet = createWallet({ ...input, address });
    appendEvent({ walletId: wallet.id, type: "wallet.created", severity: "info", message: `Wallet ${wallet.name} created in dry-run mode` });
    scheduler.schedule(wallet.id, 100);
    return reply.status(201).send({ wallet: serializeWallet(wallet) });
  });
  app.get("/api/v1/wallets/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const wallet = getWallet(id);
    if (!wallet) return reply.status(404).send({ error: "wallet_not_found" });
    return { wallet: serializeWallet(wallet, true), actions: listActions(100, id).map(serializeAction), events: listEvents(200, id).map(camelEvent) };
  });
  app.patch("/api/v1/wallets/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const current = getWallet(id);
    if (!current) return reply.status(404).send({ error: "wallet_not_found" });
    const input = walletUpdate.parse(request.body);
    if (input.automationEnabled) {
      const reference = input.privateKeyEnv === undefined ? current.private_key_env : input.privateKeyEnv;
      const validation = validatePrivateKeyReference(current.address, reference);
      if (!validation.configured || !validation.matches) return reply.status(400).send({ error: "valid_private_key_required" });
    }
    if (input.webhookId && !getWebhook(input.webhookId)) return reply.status(400).send({ error: "webhook_not_found" });
    if (input.activePolicyId && !getPolicy(input.activePolicyId)) return reply.status(400).send({ error: "policy_not_found" });
    if (input.gasReserveTfil) parseDecimal(input.gasReserveTfil);
    const wallet = updateWallet(id, input)!;
    appendEvent({ walletId: id, type: "wallet.updated", severity: input.automationEnabled ? "warning" : "info", message: input.automationEnabled ? "Live automation explicitly enabled" : "Wallet configuration updated" });
    scheduler.schedule(id, 100);
    return { wallet: serializeWallet(wallet) };
  });
  app.delete("/api/v1/wallets/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!deleteWallet(id)) return reply.status(404).send({ error: "wallet_not_found" });
    return reply.status(204).send();
  });
  app.post("/api/v1/wallets/:id/refresh", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!getWallet(id)) return reply.status(404).send({ error: "wallet_not_found" });
    const result = await scheduler.pollNow(id);
    return { result };
  });

  app.get("/api/v1/templates", async () => ({ templates }));
  app.post("/api/v1/templates/:id/copy", async (request, reply) => {
    const { id } = request.params as { id: string };
    const template = getTemplate(id);
    if (!template) return reply.status(404).send({ error: "template_not_found" });
    const body = z.object({ name: z.string().min(1).max(100).optional(), walletId: z.string().optional() }).parse(request.body ?? {});
    const policy = createPolicy({ name: body.name ?? `${template.name} 副本`, description: template.description, sourceTemplate: template.id, definition: template.policy });
    if (body.walletId) {
      if (!getWallet(body.walletId)) return reply.status(404).send({ error: "wallet_not_found" });
      updateWallet(body.walletId, { activePolicyId: policy.id });
    }
    appendEvent({ walletId: body.walletId, type: "policy.created", severity: "info", message: `Copied ${template.name}` });
    return reply.status(201).send({ policy: serializePolicy(policy) });
  });

  app.get("/api/v1/policies", async () => ({ policies: listPolicies().map(serializePolicy) }));
  app.post("/api/v1/policies", async (request, reply) => {
    const input = policyInput.parse(request.body);
    return reply.status(201).send({ policy: serializePolicy(createPolicy(input)) });
  });
  app.get("/api/v1/policies/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const policy = getPolicy(id);
    if (!policy) return reply.status(404).send({ error: "policy_not_found" });
    return { policy: serializePolicy(policy), versions: listPolicyVersions(id).map((version) => ({ ...version, definition_json: undefined, definition: JSON.parse(String(version.definition_json)) })) };
  });
  app.put("/api/v1/policies/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!getPolicy(id)) return reply.status(404).send({ error: "policy_not_found" });
    const input = policyInput.partial().parse(request.body);
    if (input.definition) policySchema.parse(input.definition);
    const policy = updatePolicy(id, input)!;
    appendEvent({ type: "policy.versioned", severity: "info", message: `${policy.name} updated to version ${policy.current_version}`, details: { policyId: id } });
    return { policy: serializePolicy(policy) };
  });
  app.delete("/api/v1/policies/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!deletePolicy(id)) return reply.status(404).send({ error: "policy_not_found" });
    return reply.status(204).send();
  });
  app.post("/api/v1/policies/:id/simulate", async (request, reply) => {
    const { id } = request.params as { id: string };
    const policy = getPolicy(id);
    if (!policy) return reply.status(404).send({ error: "policy_not_found" });
    const { walletId } = z.object({ walletId: z.string() }).parse(request.body);
    const snapshot = latestSnapshot(walletId);
    if (!snapshot) return reply.status(404).send({ error: "snapshot_not_found" });
    const result = simulatePolicy(policySchema.parse(JSON.parse(policy.definition_json)), snapshot);
    appendEvent({ walletId, snapshotId: snapshot.id, type: "policy.simulated", severity: "info", message: `${policy.name} simulated`, details: result });
    return { snapshot: serializeSnapshot(snapshot), result };
  });

  app.get("/api/v1/webhooks", async () => ({ webhooks: listWebhooks().map(serializeWebhook) }));
  app.post("/api/v1/webhooks", async (request, reply) => reply.status(201).send({ webhook: serializeWebhook(createWebhook(webhookInput.parse(request.body))) }));
  app.patch("/api/v1/webhooks/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const webhook = updateWebhook(id, webhookInput.partial().parse(request.body));
    if (!webhook) return reply.status(404).send({ error: "webhook_not_found" });
    return { webhook: serializeWebhook(webhook) };
  });
  app.delete("/api/v1/webhooks/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!deleteWebhook(id)) return reply.status(404).send({ error: "webhook_not_found" });
    return reply.status(204).send();
  });
  app.post("/api/v1/webhooks/:id/test", async (request, reply) => {
    const { id } = request.params as { id: string };
    const target = getWebhook(id);
    if (!target) return reply.status(404).send({ error: "webhook_not_found" });
    const walletId = z.object({ walletId: z.string().optional() }).parse(request.body ?? {}).walletId;
    const wallet = walletId ? getWallet(walletId) : listWallets()[0];
    if (!wallet) return reply.status(400).send({ error: "wallet_required_for_test" });
    return { result: await sendDiscord(wallet, latestSnapshot(wallet.id), { severity: "info", title: "Webhook 测试成功", lines: ["来自 Filecoin Budget Guard 的测试消息"] }, id) };
  });

  app.get("/api/v1/events", async (request) => {
    const query = z.object({ walletId: z.string().optional(), limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(request.query);
    return { events: listEvents(query.limit, query.walletId).map(camelEvent) };
  });
  app.get("/api/v1/actions", async (request) => {
    const query = z.object({ walletId: z.string().optional(), limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(request.query);
    return { actions: listActions(query.limit, query.walletId).map(serializeAction) };
  });

  app.get("/api/v1/dashboard", async () => {
    const walletRows = listWallets();
    const latest = walletRows.map((wallet) => latestSnapshot(wallet.id)).filter((snapshot): snapshot is SnapshotRow => Boolean(snapshot));
    const totalFunds = latest.reduce((sum, snapshot) => sum + BigInt(snapshot.funds), 0n);
    const monthlyRate = latest.reduce((sum, snapshot) => sum + BigInt(snapshot.lockup_rate_per_month), 0n);
    const finiteRunways = latest.filter((snapshot) => !snapshot.runway_infinite).map((snapshot) => BigInt(snapshot.runway_in_epochs));
    const minimumRunway = finiteRunways.length ? finiteRunways.reduce((min, value) => value < min ? value : min) : null;
    return {
      summary: {
        walletCount: walletRows.length,
        abnormalWallets: walletRows.filter((wallet) => wallet.status !== "healthy" || wallet.guard_state === "blocked").length,
        totalFunds: totalFunds.toString(),
        totalFundsDisplay: formatDecimal(totalFunds, 18, 2),
        monthlyRate: monthlyRate.toString(),
        monthlyRateDisplay: formatDecimal(monthlyRate, 18, 2),
        minimumRunwayDays: minimumRunway === null ? null : formatDecimal(epochsToDaysWad(minimumRunway), 18, 1),
      },
      wallets: walletRows.map((wallet) => serializeWallet(wallet)),
      recentActions: listActions(8).map(serializeAction),
      recentEvents: listEvents(8).map(camelEvent),
      demoSeries: walletRows.length === 0 ? [42, 39, 35, 31, 26, 19, 12, 7, 4, 18, 38, 45] : null,
    };
  });

  app.get("/api/v1/system", async () => {
    const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8"));
    return {
      network: { name: "Filecoin Calibration", chainId: config.chainId, rpcUrl: config.rpcUrl.replace(/([?&](?:key|token)=)[^&]+/gi, "$1••••") },
      database: { path: config.databasePath, wal: sqlite.pragma("journal_mode", { simple: true }), healthy: true },
      scheduler: scheduler.health(),
      runtime: { node: process.version, app: packageJson.version, synapseSdk: packageJson.dependencies?.["@filoz/synapse-sdk"] },
      contracts: { discovery: "Synapse SDK chain registry", paymentExplorer: "https://pay.filecoin.cloud/calibration" },
    };
  });

  app.get("/api/v1/guard/wallets/:walletId", async (request, reply) => {
    const { walletId } = request.params as { walletId: string };
    const wallet = getWallet(walletId);
    if (!wallet) return reply.status(404).send({ error: "wallet_not_found" });
    const snapshot = latestSnapshot(walletId);
    const now = Date.now();
    const expiresAt = snapshot ? snapshot.observed_at + config.guardMaxSnapshotAgeSeconds * 1_000 : now;
    const stale = !snapshot || expiresAt <= now;
    const allowed = !stale && wallet.guard_state === "allowed" && wallet.status !== "degraded";
    return {
      allowed,
      reason: stale ? "Latest snapshot is stale or missing; Guard failed closed" : wallet.status === "degraded" ? "Wallet monitoring is degraded" : wallet.guard_reason ?? (allowed ? "Policy allows new storage" : "Policy blocked new storage"),
      observedAt: snapshot?.observed_at ?? null,
      expiresAt,
      snapshotId: snapshot?.id ?? null,
      chainId: config.chainId,
    };
  });

  const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../web");
  if (existsSync(webRoot)) {
    await app.register(fastifyStatic, { root: webRoot, wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      if (request.method === "GET" && !request.url.startsWith("/api/")) return reply.sendFile("index.html");
      return reply.status(404).send({ error: "not_found" });
    });
  }

  return { app, scheduler };
}
