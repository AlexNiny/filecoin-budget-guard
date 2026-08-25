import { describe, expect, it } from "vitest";
import { parseDecimal } from "../shared/amount.js";
import type { Policy } from "../shared/policy.js";
import { simulatePolicy } from "./policy-engine.js";
import type { SnapshotRow } from "./repository.js";

const snapshot: SnapshotRow = {
  id: "s1", wallet_id: "w1", observed_at: Date.now(), status: "ok", error: null,
  funds: parseDecimal("1").toString(), available_funds: "0", debt: parseDecimal("1").toString(),
  lockup_rate_per_epoch: "1", lockup_rate_per_month: parseDecimal("2").toString(),
  total_lockup: "0", total_fixed_lockup: "0", total_rate_based_lockup: "0",
  runway_in_epochs: (2n * 2_880n).toString(), gross_coverage_in_epochs: (3n * 2_880n).toString(),
  runway_infinite: 0, wallet_usdfc: parseDecimal("20").toString(), wallet_tfil: parseDecimal("1").toString(), epoch: "100",
};

describe("rule conflict simulation", () => {
  it("selects only the highest-priority top-up and allows any blocking rule to win", () => {
    const policy: Policy = { version: 1, rules: [
      { id: "low", priority: 10, when: { all: [{ metric: "runway_days", op: "lt", value: "30" }] }, consecutiveSamples: 2, cooldownSeconds: 1800, actions: [{ type: "filecoinPay.topUpToRunway", targetDays: "45", maxPerAction: "5", maxPerDay: "10", walletReserve: "1", minimumAmount: "0.01" }], recoveryActions: [] },
      { id: "high", priority: 20, when: { all: [{ metric: "runway_days", op: "lt", value: "7" }] }, consecutiveSamples: 1, cooldownSeconds: 1800, actions: [{ type: "filecoinPay.topUpToRunway", targetDays: "90", maxPerAction: "10", maxPerDay: "20", walletReserve: "1", minimumAmount: "0.01" }], recoveryActions: [] },
      { id: "debt-block", priority: 100, when: { all: [{ metric: "debt_usdfc", op: "gt", value: "0" }] }, consecutiveSamples: 1, cooldownSeconds: 0, actions: [{ type: "guard.setState", state: "blocked" }], recoveryActions: [] },
    ] };
    const result = simulatePolicy(policy, snapshot);
    expect(result.resolution.topUp?.ruleId).toBe("high");
    expect(result.resolution.guardState).toBe("blocked");
  });
});
