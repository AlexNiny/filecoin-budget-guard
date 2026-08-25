import { describe, expect, it } from "vitest";
import { MAX_UINT256, parseDecimal } from "./amount.js";
import { evaluateGroup, isInfiniteRunway, policySchema, type MetricSnapshot, type Policy } from "./policy.js";
import { templates } from "./templates.js";

const snapshot = (overrides: Partial<MetricSnapshot> = {}): MetricSnapshot => ({
  funds: parseDecimal("10"), availableFunds: parseDecimal("8"), debt: 0n,
  lockupRatePerMonth: parseDecimal("2"), runwayInEpochs: 20n * 2_880n,
  grossCoverageInEpochs: 25n * 2_880n, walletUsdfc: parseDecimal("12"), walletTfil: parseDecimal("1"),
  observedAtMs: 1_000_000, ...overrides,
});

describe("policy conditions", () => {
  it("evaluates nested all/any groups", () => {
    const result = evaluateGroup({ all: [
      { metric: "runway_days", op: "lt", value: "30" },
      { any: [
        { metric: "debt_usdfc", op: "gt", value: "0" },
        { metric: "wallet_usdfc", op: "gte", value: "10" },
      ] },
    ] }, snapshot(), 1_001_000);
    expect(result).toBe(true);
  });

  it("treats zero-rate runway sentinel as infinite and never low", () => {
    const infinite = snapshot({ runwayInEpochs: MAX_UINT256 });
    expect(isInfiniteRunway(infinite)).toBe(true);
    expect(evaluateGroup({ all: [{ metric: "runway_days", op: "lt", value: "999999" }] }, infinite)).toBe(false);
  });

  it("evaluates snapshot staleness using integer seconds", () => {
    expect(evaluateGroup({ all: [{ metric: "snapshot_age_seconds", op: "gt", value: "90" }] }, snapshot(), 1_091_001)).toBe(true);
  });
});

describe("policy schema and templates", () => {
  it("accepts all built-in templates", () => {
    for (const template of templates) expect(policySchema.safeParse(template.policy).success).toBe(true);
  });

  it("rejects duplicate rule IDs and arbitrary actions", () => {
    const base = structuredClone(templates[0].policy) as Policy;
    base.rules[1].id = base.rules[0].id;
    expect(policySchema.safeParse(base).success).toBe(false);
    const unsafe = structuredClone(templates[0].policy) as unknown as { rules: Array<{ actions: unknown[] }> };
    unsafe.rules[0].actions = [{ type: "javascript.eval", code: "process.exit()" }];
    expect(policySchema.safeParse(unsafe).success).toBe(false);
  });
});
