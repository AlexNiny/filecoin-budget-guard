import type { Policy } from "./policy.js";

const notification = (severity: "warning" | "critical" | "info", message: string) => ({
  type: "discord.notify" as const,
  severity,
  message,
});

export const templates: Array<{ id: string; name: string; description: string; policy: Policy }> = [
  {
    id: "alert-only",
    name: "Alert Only",
    description: "只监控与告警，不执行充值或阻断。",
    policy: {
      version: 1,
      rules: [
        {
          id: "runway-warning",
          name: "Runway 低于 14 天",
          priority: 100,
          when: { all: [{ metric: "runway_days", op: "lt", value: "14" }] },
          recoverWhen: { all: [{ metric: "runway_days", op: "gt", value: "14" }] },
          consecutiveSamples: 2,
          recoveryConsecutiveSamples: 2,
          cooldownSeconds: 21_600,
          actions: [notification("warning", "Runway 已低于 14 天")],
          recoveryActions: [notification("info", "Runway 已恢复到 14 天以上")],
        },
        {
          id: "critical-health",
          name: "紧急资金健康",
          priority: 200,
          when: { any: [
            { metric: "runway_days", op: "lt", value: "7" },
            { metric: "debt_usdfc", op: "gt", value: "0" },
          ] },
          recoverWhen: { all: [
            { metric: "runway_days", op: "gt", value: "7" },
            { metric: "debt_usdfc", op: "eq", value: "0" },
          ] },
          consecutiveSamples: 1,
          recoveryConsecutiveSamples: 2,
          cooldownSeconds: 21_600,
          actions: [notification("critical", "Runway 低于 7 天或账户存在债务")],
          recoveryActions: [notification("info", "紧急资金状态已恢复")],
        },
      ],
    },
  },
  {
    id: "balanced-guardian",
    name: "Balanced Guardian",
    description: "30 天触发补足至 45 天；3 天或债务时阻断。",
    policy: {
      version: 1,
      rules: [
        {
          id: "balanced-top-up",
          name: "补足至 45 天",
          priority: 150,
          when: { all: [{ metric: "runway_days", op: "lt", value: "30" }] },
          recoverWhen: { all: [{ metric: "runway_days", op: "gte", value: "30" }] },
          consecutiveSamples: 2,
          recoveryConsecutiveSamples: 2,
          cooldownSeconds: 1_800,
          actions: [
            { type: "filecoinPay.topUpToRunway", targetDays: "45", maxPerAction: "5", maxPerDay: "10", walletReserve: "0.5", minimumAmount: "0.01" },
            notification("warning", "预算守护器准备补足到 45 天 Runway"),
          ],
          recoveryActions: [notification("info", "Runway 已回到补足阈值以上")],
        },
        {
          id: "balanced-guard",
          name: "紧急阻断",
          priority: 300,
          when: { any: [
            { metric: "runway_days", op: "lt", value: "3" },
            { metric: "debt_usdfc", op: "gt", value: "0" },
          ] },
          recoverWhen: { all: [
            { metric: "runway_days", op: "gt", value: "7" },
            { metric: "debt_usdfc", op: "eq", value: "0" },
          ] },
          consecutiveSamples: 1,
          recoveryConsecutiveSamples: 2,
          cooldownSeconds: 1_800,
          actions: [
            { type: "guard.setState", state: "blocked", reason: "Runway 低于 3 天或账户存在债务" },
            notification("critical", "Guard 已阻断新的存储请求"),
          ],
          recoveryActions: [
            { type: "guard.setState", state: "allowed", reason: "Runway 已恢复到 7 天以上且无债务" },
            notification("info", "Guard 已恢复放行"),
          ],
        },
      ],
    },
  },
  {
    id: "conservative-treasury",
    name: "Conservative Treasury",
    description: "60 天触发补足至 90 天；14 天或债务时阻断。",
    policy: {
      version: 1,
      rules: [
        {
          id: "treasury-top-up",
          name: "补足至 90 天",
          priority: 150,
          when: { all: [{ metric: "runway_days", op: "lt", value: "60" }] },
          recoverWhen: { all: [{ metric: "runway_days", op: "gte", value: "60" }] },
          consecutiveSamples: 2,
          recoveryConsecutiveSamples: 2,
          cooldownSeconds: 1_800,
          actions: [
            { type: "filecoinPay.topUpToRunway", targetDays: "90", maxPerAction: "10", maxPerDay: "20", walletReserve: "1", minimumAmount: "0.01" },
            notification("warning", "保守资金策略准备补足到 90 天 Runway"),
          ],
          recoveryActions: [notification("info", "Runway 已回到 60 天以上")],
        },
        {
          id: "treasury-guard",
          name: "保守阻断",
          priority: 300,
          when: { any: [
            { metric: "runway_days", op: "lt", value: "14" },
            { metric: "debt_usdfc", op: "gt", value: "0" },
          ] },
          recoverWhen: { all: [
            { metric: "runway_days", op: "gt", value: "30" },
            { metric: "debt_usdfc", op: "eq", value: "0" },
          ] },
          consecutiveSamples: 1,
          recoveryConsecutiveSamples: 2,
          cooldownSeconds: 1_800,
          actions: [
            { type: "guard.setState", state: "blocked", reason: "Runway 低于 14 天或账户存在债务" },
            notification("critical", "Treasury Guard 已阻断新的存储请求"),
          ],
          recoveryActions: [
            { type: "guard.setState", state: "allowed", reason: "Runway 已恢复到 30 天以上且无债务" },
            notification("info", "Treasury Guard 已恢复放行"),
          ],
        },
      ],
    },
  },
];

export function getTemplate(id: string) {
  return templates.find((template) => template.id === id);
}
