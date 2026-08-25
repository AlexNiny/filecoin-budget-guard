import { z } from "zod";
import { epochsToDaysWad, MAX_UINT256, parseDecimal, WAD } from "./amount.js";

export const metricNames = [
  "runway_days",
  "gross_coverage_days",
  "funds_usdfc",
  "available_usdfc",
  "debt_usdfc",
  "wallet_usdfc",
  "wallet_tfil",
  "monthly_rate_usdfc",
  "snapshot_age_seconds",
] as const;

export type MetricName = typeof metricNames[number];
export type Comparator = "lt" | "lte" | "eq" | "gte" | "gt";

export type Condition = {
  metric: MetricName;
  op: Comparator;
  value: string;
};

export type ConditionGroup =
  | { all: Array<Condition | ConditionGroup> }
  | { any: Array<Condition | ConditionGroup> };

export type DiscordAction = {
  type: "discord.notify";
  severity: "warning" | "critical" | "info";
  message?: string;
  webhookId?: string;
};

export type TopUpAction = {
  type: "filecoinPay.topUpToRunway";
  targetDays: string;
  maxPerAction: string;
  maxPerDay: string;
  walletReserve: string;
  minimumAmount: string;
};

export type GuardAction = {
  type: "guard.setState";
  state: "allowed" | "blocked";
  reason?: string;
};

export type Action = DiscordAction | TopUpAction | GuardAction;

export type PolicyRule = {
  id: string;
  name?: string;
  priority: number;
  when: ConditionGroup;
  recoverWhen?: ConditionGroup;
  consecutiveSamples: number;
  recoveryConsecutiveSamples?: number;
  cooldownSeconds: number;
  actions: Action[];
  recoveryActions: Action[];
};

export type Policy = { version: 1; rules: PolicyRule[] };

const conditionSchema: z.ZodType<Condition> = z.object({
  metric: z.enum(metricNames),
  op: z.enum(["lt", "lte", "eq", "gte", "gt"]),
  value: z.string().regex(/^\d+(\.\d+)?$/),
});

const conditionGroupSchema: z.ZodType<ConditionGroup> = z.lazy(() => z.union([
  z.object({ all: z.array(z.union([conditionSchema, conditionGroupSchema])).min(1) }),
  z.object({ any: z.array(z.union([conditionSchema, conditionGroupSchema])).min(1) }),
]));

const actionSchema: z.ZodType<Action> = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("discord.notify"),
    severity: z.enum(["warning", "critical", "info"]),
    message: z.string().max(300).optional(),
    webhookId: z.string().optional(),
  }),
  z.object({
    type: z.literal("filecoinPay.topUpToRunway"),
    targetDays: z.string().regex(/^\d+$/),
    maxPerAction: z.string().regex(/^\d+(\.\d+)?$/),
    maxPerDay: z.string().regex(/^\d+(\.\d+)?$/),
    walletReserve: z.string().regex(/^\d+(\.\d+)?$/),
    minimumAmount: z.string().regex(/^\d+(\.\d+)?$/),
  }),
  z.object({
    type: z.literal("guard.setState"),
    state: z.enum(["allowed", "blocked"]),
    reason: z.string().max(300).optional(),
  }),
]);

export const policySchema: z.ZodType<Policy> = z.object({
  version: z.literal(1),
  rules: z.array(z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/),
    name: z.string().max(100).optional(),
    priority: z.number().int().min(0).max(10_000),
    when: conditionGroupSchema,
    recoverWhen: conditionGroupSchema.optional(),
    consecutiveSamples: z.number().int().min(1).max(100),
    recoveryConsecutiveSamples: z.number().int().min(1).max(100).optional(),
    cooldownSeconds: z.number().int().min(0).max(31_536_000),
    actions: z.array(actionSchema).min(1),
    recoveryActions: z.array(actionSchema),
  })).min(1),
}).superRefine((policy, context) => {
  const ids = new Set<string>();
  for (const [index, rule] of policy.rules.entries()) {
    if (ids.has(rule.id)) {
      context.addIssue({ code: "custom", path: ["rules", index, "id"], message: "Rule IDs must be unique" });
    }
    ids.add(rule.id);
    if (rule.actions.filter((action) => action.type === "filecoinPay.topUpToRunway").length > 1) {
      context.addIssue({ code: "custom", path: ["rules", index, "actions"], message: "A rule may contain at most one top-up action" });
    }
  }
});

export type MetricSnapshot = {
  funds: bigint;
  availableFunds: bigint;
  debt: bigint;
  lockupRatePerMonth: bigint;
  runwayInEpochs: bigint;
  grossCoverageInEpochs: bigint;
  walletUsdfc: bigint;
  walletTfil: bigint;
  observedAtMs: number;
};

export function metricValue(metric: MetricName, snapshot: MetricSnapshot, nowMs = Date.now()): bigint {
  switch (metric) {
    case "runway_days": return epochsToDaysWad(snapshot.runwayInEpochs);
    case "gross_coverage_days": return epochsToDaysWad(snapshot.grossCoverageInEpochs);
    case "funds_usdfc": return snapshot.funds;
    case "available_usdfc": return snapshot.availableFunds;
    case "debt_usdfc": return snapshot.debt;
    case "wallet_usdfc": return snapshot.walletUsdfc;
    case "wallet_tfil": return snapshot.walletTfil;
    case "monthly_rate_usdfc": return snapshot.lockupRatePerMonth;
    case "snapshot_age_seconds": return BigInt(Math.max(0, Math.floor((nowMs - snapshot.observedAtMs) / 1_000))) * WAD;
  }
}

function isCondition(value: Condition | ConditionGroup): value is Condition {
  return "metric" in value;
}

function threshold(metric: MetricName, value: string): bigint {
  if (metric === "snapshot_age_seconds" || metric.endsWith("_days")) return parseDecimal(value, 18);
  return parseDecimal(value, 18);
}

export function evaluateCondition(condition: Condition, snapshot: MetricSnapshot, nowMs = Date.now()): boolean {
  const left = metricValue(condition.metric, snapshot, nowMs);
  const right = threshold(condition.metric, condition.value);
  if (left === MAX_UINT256) return condition.op === "gte" || condition.op === "gt";
  switch (condition.op) {
    case "lt": return left < right;
    case "lte": return left <= right;
    case "eq": return left === right;
    case "gte": return left >= right;
    case "gt": return left > right;
  }
}

export function evaluateGroup(group: ConditionGroup, snapshot: MetricSnapshot, nowMs = Date.now()): boolean {
  if ("all" in group) return group.all.every((item) => isCondition(item) ? evaluateCondition(item, snapshot, nowMs) : evaluateGroup(item, snapshot, nowMs));
  return group.any.some((item) => isCondition(item) ? evaluateCondition(item, snapshot, nowMs) : evaluateGroup(item, snapshot, nowMs));
}

export function isInfiniteRunway(snapshot: Pick<MetricSnapshot, "runwayInEpochs">): boolean {
  return snapshot.runwayInEpochs >= MAX_UINT256;
}
