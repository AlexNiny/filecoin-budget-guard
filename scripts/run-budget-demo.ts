import { formatUnits, parseUnits } from "viem";
import { calculateTopUp, parseDecimal } from "../src/shared/amount.js";
import { getTemplate } from "../src/shared/templates.js";
import { collectAccount, explorerTransaction } from "../src/server/filecoin.js";
import { migrateDatabase } from "../src/server/db/index.js";
import { PolicyEngine } from "../src/server/policy-engine.js";
import {
  appendEvent,
  createPolicy,
  getPolicy,
  getWallet,
  listActions,
  listPolicies,
  listWallets,
  saveSnapshot,
  updatePolicy,
  updateWallet,
  type SnapshotRow,
} from "../src/server/repository.js";

const walletId = process.argv[2] ?? listWallets()[0]?.id;
if (!walletId) throw new Error("Usage: npm run demo:budget -- <walletId>");

migrateDatabase();

const initialWallet = getWallet(walletId);
if (!initialWallet) throw new Error("Configured wallet not found");
if (!initialWallet.private_key_env) throw new Error("The demo wallet needs a private-key environment reference");
if (BigInt(initialWallet.last_observed_at ?? 0) === 0n) throw new Error("The demo wallet has no observed onchain state");

const template = getTemplate("balanced-guardian");
if (!template) throw new Error("Balanced Guardian template is missing");
const definition = structuredClone(template.policy);
const topUpRule = definition.rules.find((rule) => rule.id === "balanced-top-up");
if (!topUpRule) throw new Error("Balanced Guardian top-up rule is missing");
topUpRule.name = "补足至 45 天（Cycle 4 演示阈值 35 天）";
topUpRule.when = { all: [{ metric: "runway_days", op: "lt", value: "35" }] };
topUpRule.recoverWhen = { all: [{ metric: "runway_days", op: "gte", value: "35" }] };

const policyName = "Balanced Guardian Demo / 35→45";
let policy = listPolicies().find((candidate) => candidate.name === policyName);
if (!policy) {
  policy = createPolicy({
    name: policyName,
    description: "Cycle 4 canonical live demo: real 32-day runway triggers a constrained top-up to 45 days.",
    sourceTemplate: "balanced-guardian",
    definition,
  });
}

const previousConfirmed = listActions(200, walletId).find((action) =>
  action.type === "filecoinPay.topUpToRunway" && action.status === "confirmed" && action.rule_id === "balanced-top-up"
);
if (previousConfirmed) {
  throw new Error(`A confirmed Balanced Guardian demo top-up already exists: ${previousConfirmed.tx_hash ?? previousConfirmed.id}`);
}

updateWallet(walletId, { activePolicyId: policy.id, automationEnabled: false });
appendEvent({
  walletId,
  type: "demo.phase.entered",
  severity: "warning",
  message: "Canonical demo entered DRY-RUN with Balanced Guardian Demo",
  details: { phase: "dry-run", policyId: policy.id, policyVersion: policy.current_version, thresholdDays: "35", targetDays: "45", consecutiveSamples: topUpRule.consecutiveSamples },
});

const engine = new PolicyEngine();
async function sampleAndEvaluate(stage: string): Promise<SnapshotRow> {
  const wallet = getWallet(walletId);
  if (!wallet) throw new Error("Wallet disappeared during demo execution");
  const snapshot = saveSnapshot(walletId, await collectAccount(wallet));
  appendEvent({
    walletId,
    snapshotId: snapshot.id,
    type: "snapshot.collected",
    severity: "info",
    message: `Collected account summary at epoch ${snapshot.epoch}`,
    details: { demoStage: stage },
  });
  await engine.evaluate(getWallet(walletId) ?? wallet, snapshot);
  return snapshot;
}

const beforeFirst = await sampleAndEvaluate("dry-run-sample-1");
const beforeSecond = await sampleAndEvaluate("dry-run-sample-2");
const dryRunAction = listActions(50, walletId).find((action) => action.status === "dry_run" && action.rule_id === "balanced-top-up");
if (!dryRunAction) throw new Error("Balanced Guardian did not produce the expected Dry-run action");

appendEvent({
  walletId,
  snapshotId: beforeSecond.id,
  type: "demo.dry_run.verified",
  severity: "warning",
  message: `Dry-run verified: policy would deposit ${formatUnits(BigInt(dryRunAction.amount ?? "0"), 18)} tUSDFC`,
  details: { actionId: dryRunAction.id, amount: dryRunAction.amount, policyId: policy.id, policyVersion: policy.current_version },
});

const currentPolicy = getPolicy(policy.id);
if (!currentPolicy) throw new Error("Demo policy disappeared before live promotion");
policy = updatePolicy(currentPolicy.id, { definition }) ?? currentPolicy;

const action = topUpRule.actions.find((candidate) => candidate.type === "filecoinPay.topUpToRunway");
if (!action || action.type !== "filecoinPay.topUpToRunway") throw new Error("Top-up action is missing");
const expectedTopUp = calculateTopUp({
  targetDays: action.targetDays,
  debt: BigInt(beforeSecond.debt),
  lockupRatePerEpoch: BigInt(beforeSecond.lockup_rate_per_epoch),
  availableFunds: BigInt(beforeSecond.available_funds),
  maxPerAction: parseDecimal(action.maxPerAction),
  remainingDaily: parseDecimal(action.maxPerDay),
  walletBalance: BigInt(beforeSecond.wallet_usdfc),
  walletReserve: parseDecimal(action.walletReserve),
});
const maximumLiveTopUp = parseUnits(process.env.DEMO_MAX_LIVE_TOPUP_USDFC ?? "0.1", 18);
if (expectedTopUp <= 0n || expectedTopUp > maximumLiveTopUp) {
  throw new Error(`Refusing live top-up ${formatUnits(expectedTopUp, 18)} tUSDFC; expected 0 < amount <= ${formatUnits(maximumLiveTopUp, 18)}`);
}

updateWallet(walletId, { automationEnabled: true });
appendEvent({
  walletId,
  snapshotId: beforeSecond.id,
  type: "automation.enabled",
  severity: "warning",
  message: `LIVE AUTOMATION explicitly enabled after Dry-run verification; capped demo expectation ${formatUnits(expectedTopUp, 18)} tUSDFC`,
  details: {
    dryRunActionId: dryRunAction.id,
    expectedAmount: expectedTopUp.toString(),
    maximumAmount: maximumLiveTopUp.toString(),
    policyId: policy.id,
    policyVersion: policy.current_version,
  },
});

await sampleAndEvaluate("live-sample-1");
await sampleAndEvaluate("live-sample-2");

const confirmedAction = listActions(50, walletId).find((candidate) =>
  candidate.status === "confirmed" && candidate.rule_id === "balanced-top-up" && candidate.tx_hash
);
if (!confirmedAction?.tx_hash) throw new Error("Live automation did not produce a confirmed top-up transaction");

const afterFirst = await sampleAndEvaluate("recovery-sample-1");
const afterSecond = await sampleAndEvaluate("recovery-sample-2");
appendEvent({
  walletId,
  snapshotId: afterSecond.id,
  type: "demo.completed",
  severity: "info",
  message: `Canonical decision loop completed: runway ${Number(BigInt(beforeFirst.runway_in_epochs)) / 2_880}d → ${Number(BigInt(afterSecond.runway_in_epochs)) / 2_880}d`,
  details: {
    policyId: policy.id,
    policyVersion: policy.current_version,
    dryRunActionId: dryRunAction.id,
    confirmedActionId: confirmedAction.id,
    txHash: confirmedAction.tx_hash,
    explorerUrl: explorerTransaction(confirmedAction.tx_hash),
    amount: confirmedAction.amount,
    beforeSnapshotId: beforeFirst.id,
    afterSnapshotId: afterSecond.id,
    beforeRunwayInEpochs: beforeFirst.runway_in_epochs,
    afterRunwayInEpochs: afterSecond.runway_in_epochs,
  },
});

updateWallet(walletId, { automationEnabled: false });
appendEvent({
  walletId,
  snapshotId: afterSecond.id,
  type: "automation.disabled_after_demo",
  severity: "info",
  message: "Canonical live transaction is complete; wallet returned to DRY-RUN for safe presentation",
  details: { confirmedActionId: confirmedAction.id, txHash: confirmedAction.tx_hash },
});

console.log(JSON.stringify({
  wallet: { id: initialWallet.id, address: initialWallet.address },
  policy: { id: policy.id, name: policy.name, version: policy.current_version },
  dryRun: { actionId: dryRunAction.id, amountUsdfc: formatUnits(BigInt(dryRunAction.amount ?? "0"), 18) },
  live: {
    actionId: confirmedAction.id,
    amountUsdfc: formatUnits(BigInt(confirmedAction.amount ?? "0"), 18),
    txHash: confirmedAction.tx_hash,
    explorerUrl: explorerTransaction(confirmedAction.tx_hash),
  },
  runway: {
    beforeEpochs: beforeFirst.runway_in_epochs,
    beforeDays: Number(BigInt(beforeFirst.runway_in_epochs)) / 2_880,
    afterEpochs: afterSecond.runway_in_epochs,
    afterDays: Number(BigInt(afterSecond.runway_in_epochs)) / 2_880,
  },
}, null, 2));
