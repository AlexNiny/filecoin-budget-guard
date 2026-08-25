import { calculateTopUp, formatDecimal, maxBigInt, parseDecimal } from "../shared/amount.js";
import {
  evaluateGroup,
  policySchema,
  type Action,
  type MetricSnapshot,
  type Policy,
  type PolicyRule,
  type TopUpAction,
} from "../shared/policy.js";
import { collectAccount, submitTopUp, waitForTopUp } from "./filecoin.js";
import { sendDiscord } from "./notifier.js";
import {
  appendEvent,
  createAction,
  dailyTopUpTotal,
  getPolicy,
  getRuleState,
  saveSnapshot,
  setGuard,
  updateAction,
  updateRuleState,
  type RuleStateRow,
  type SnapshotRow,
  type WalletRow,
} from "./repository.js";

const severityRank = { info: 0, warning: 1, critical: 2 } as const;

function toMetricSnapshot(snapshot: SnapshotRow): MetricSnapshot {
  return {
    funds: BigInt(snapshot.funds),
    availableFunds: BigInt(snapshot.available_funds),
    debt: BigInt(snapshot.debt),
    lockupRatePerMonth: BigInt(snapshot.lockup_rate_per_month),
    runwayInEpochs: BigInt(snapshot.runway_in_epochs),
    grossCoverageInEpochs: BigInt(snapshot.gross_coverage_in_epochs),
    walletUsdfc: BigInt(snapshot.wallet_usdfc),
    walletTfil: BigInt(snapshot.wallet_tfil),
    observedAtMs: snapshot.observed_at,
  };
}

type Triggered = { rule: PolicyRule; actions: Action[]; recovery: boolean };

function ruleHasBlock(rule: PolicyRule) {
  return rule.actions.some((action) => action.type === "guard.setState" && action.state === "blocked");
}

function cooldownReady(state: RuleStateRow, rule: PolicyRule, now: number) {
  return !state.last_executed_at || now - state.last_executed_at >= rule.cooldownSeconds * 1_000;
}

export function simulatePolicy(policy: Policy, snapshot: SnapshotRow, now = Date.now()) {
  const metrics = toMetricSnapshot(snapshot);
  const matches = policy.rules.map((rule) => ({
    ruleId: rule.id,
    name: rule.name ?? rule.id,
    priority: rule.priority,
    matched: evaluateGroup(rule.when, metrics, now),
    recoveryMatched: rule.recoverWhen ? evaluateGroup(rule.recoverWhen, metrics, now) : !evaluateGroup(rule.when, metrics, now),
    actions: rule.actions,
  }));
  const matched = matches.filter((result) => result.matched).sort((a, b) => b.priority - a.priority);
  const topUp = matched.flatMap((result) => result.actions.map((action) => ({ action, priority: result.priority, ruleId: result.ruleId })))
    .filter((candidate): candidate is { action: TopUpAction; priority: number; ruleId: string } => candidate.action.type === "filecoinPay.topUpToRunway")
    .sort((a, b) => b.priority - a.priority)[0] ?? null;
  const guardBlocked = matched.some((result) => result.actions.some((action) => action.type === "guard.setState" && action.state === "blocked"));
  return { matches, resolution: { topUp, guardState: guardBlocked ? "blocked" : "unchanged", notificationCount: matched.flatMap((result) => result.actions).filter((action) => action.type === "discord.notify").length } };
}

export class PolicyEngine {
  async evaluate(wallet: WalletRow, snapshot: SnapshotRow) {
    if (!wallet.active_policy_id) return;
    const policyRow = getPolicy(wallet.active_policy_id);
    if (!policyRow) return;
    const policy = policySchema.parse(JSON.parse(policyRow.definition_json));
    const metrics = toMetricSnapshot(snapshot);
    const now = Date.now();
    const triggered: Triggered[] = [];
    const states = new Map<string, RuleStateRow>();

    for (const rule of policy.rules) {
      const state = getRuleState(wallet.id, policyRow.id, policyRow.current_version, rule.id);
      const matched = evaluateGroup(rule.when, metrics, now);
      const recoveryMatched = rule.recoverWhen ? evaluateGroup(rule.recoverWhen, metrics, now) : !matched;
      if (!state.active) {
        state.recovery_hits = 0;
        state.consecutive_hits = matched ? state.consecutive_hits + 1 : 0;
        if (state.consecutive_hits >= rule.consecutiveSamples && cooldownReady(state, rule, now)) {
          state.active = 1;
          state.last_executed_at = now;
          state.consecutive_hits = 0;
          if (rule.actions.some((action) => action.type === "discord.notify")) state.last_notified_at = now;
          triggered.push({ rule, actions: rule.actions, recovery: false });
        }
      } else {
        state.recovery_hits = recoveryMatched ? state.recovery_hits + 1 : 0;
        if (state.recovery_hits >= (rule.recoveryConsecutiveSamples ?? 2)) {
          state.active = 0;
          state.recovery_hits = 0;
          state.consecutive_hits = 0;
          state.last_executed_at = now;
          if (rule.recoveryActions.some((action) => action.type === "discord.notify")) state.last_notified_at = now;
          triggered.push({ rule, actions: rule.recoveryActions, recovery: true });
        } else if (matched && cooldownReady(state, rule, now)) {
          const recurring = rule.actions.filter((action) => action.type === "filecoinPay.topUpToRunway" ||
            (action.type === "discord.notify" && (!state.last_notified_at || now - state.last_notified_at >= 21_600_000)));
          if (recurring.length > 0) {
            state.last_executed_at = now;
            if (recurring.some((action) => action.type === "discord.notify")) state.last_notified_at = now;
            triggered.push({ rule, actions: recurring, recovery: false });
          }
        }
      }
      updateRuleState(state);
      states.set(rule.id, state);
    }

    appendEvent({
      walletId: wallet.id,
      snapshotId: snapshot.id,
      type: "policy.evaluated",
      severity: "info",
      message: `${policyRow.name} evaluated`,
      details: { policyId: policyRow.id, policyVersion: policyRow.current_version, triggeredRules: triggered.map((item) => item.rule.id) },
    });

    if (triggered.length === 0) return;

    const activeBlockingRules = policy.rules.filter((rule) => states.get(rule.id)?.active && ruleHasBlock(rule));
    const blockingTransition = triggered.flatMap((item) => item.actions.map((action) => ({ action, priority: item.rule.priority })))
      .filter((item) => item.action.type === "guard.setState" && item.action.state === "blocked")
      .sort((a, b) => b.priority - a.priority)[0];
    const allowingRecovery = triggered.flatMap((item) => item.actions)
      .find((action) => action.type === "guard.setState" && action.state === "allowed");

    if (blockingTransition?.action.type === "guard.setState") {
      setGuard(wallet.id, "blocked", blockingTransition.action.reason ?? "Policy rule blocked this wallet");
      wallet.guard_state = "blocked";
    } else if (allowingRecovery?.type === "guard.setState" && activeBlockingRules.length === 0) {
      setGuard(wallet.id, "allowed", allowingRecovery.reason ?? "Policy recovery conditions met");
      wallet.guard_state = "allowed";
    }

    const topUpCandidate = triggered
      .flatMap((item) => item.actions.map((action) => ({ action, rule: item.rule })))
      .filter((item): item is { action: TopUpAction; rule: PolicyRule } => item.action.type === "filecoinPay.topUpToRunway")
      .sort((a, b) => b.rule.priority - a.rule.priority)[0];

    const outcomeLines: string[] = [];
    if (topUpCandidate) {
      const outcome = await this.executeTopUp(wallet, snapshot, topUpCandidate.rule, topUpCandidate.action);
      outcomeLines.push(outcome);
    }

    const discordActions = triggered.flatMap((item) => item.actions.map((action) => ({ action, rule: item.rule, recovery: item.recovery })))
      .filter((item) => item.action.type === "discord.notify");
    if (discordActions.length > 0 || outcomeLines.length > 0) {
      const severity = discordActions.reduce<"info" | "warning" | "critical">((current, item) => {
        if (item.action.type !== "discord.notify") return current;
        return severityRank[item.action.severity] > severityRank[current] ? item.action.severity : current;
      }, outcomeLines.some((line) => /失败|不足|跳过/.test(line)) ? "critical" : "info");
      const policyLines = discordActions.map((item) => {
        if (item.action.type !== "discord.notify") return "";
        return `${item.recovery ? "恢复" : "规则"} ${item.rule.name ?? item.rule.id}：${item.action.message ?? item.action.severity}`;
      }).filter(Boolean);
      try {
        await sendDiscord(wallet, snapshot, {
          severity,
          title: `${policyRow.name} 策略事件`,
          lines: [...policyLines, ...outcomeLines, `Guard：${wallet.guard_state}`],
        });
      } catch (error) {
        appendEvent({ walletId: wallet.id, snapshotId: snapshot.id, type: "discord.failed", severity: "critical", message: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  private async executeTopUp(wallet: WalletRow, snapshot: SnapshotRow, rule: PolicyRule, action: TopUpAction): Promise<string> {
    const dailyStart = new Date();
    dailyStart.setUTCHours(0, 0, 0, 0);
    const maxPerDay = parseDecimal(action.maxPerDay);
    const spentToday = dailyTopUpTotal(wallet.id, dailyStart.getTime());
    const remainingDaily = maxBigInt(0n, maxPerDay - spentToday);
    const actual = calculateTopUp({
      targetDays: action.targetDays,
      debt: BigInt(snapshot.debt),
      lockupRatePerEpoch: BigInt(snapshot.lockup_rate_per_epoch),
      availableFunds: BigInt(snapshot.available_funds),
      maxPerAction: parseDecimal(action.maxPerAction),
      remainingDaily,
      walletBalance: BigInt(snapshot.wallet_usdfc),
      walletReserve: parseDecimal(action.walletReserve),
    });
    const amountLabel = `${formatDecimal(actual, 18, 6)} tUSDFC`;
    const idempotencyKey = `${wallet.id}:${rule.id}:${snapshot.id}:${action.targetDays}`;
    const minimum = parseDecimal(action.minimumAmount);
    const gasReserve = parseDecimal(wallet.gas_reserve_tfil);

    let refusal: string | undefined;
    if (BigInt(snapshot.wallet_tfil) < gasReserve) refusal = `tFIL 低于 gas 保留额 ${wallet.gas_reserve_tfil}`;
    else if (remainingDaily <= 0n) refusal = `已达到每日上限 ${action.maxPerDay} tUSDFC`;
    else if (actual < minimum) refusal = `计算金额 ${amountLabel} 低于最小充值额 ${action.minimumAmount}`;

    if (refusal) {
      createAction({ walletId: wallet.id, snapshotId: snapshot.id, ruleId: rule.id, type: action.type, status: "skipped", idempotencyKey, amount: actual.toString(), details: { reason: refusal, targetDays: action.targetDays } });
      appendEvent({ walletId: wallet.id, snapshotId: snapshot.id, type: "topup.skipped", severity: "critical", message: refusal, details: { amount: actual.toString(), ruleId: rule.id } });
      return `充值跳过：${refusal}`;
    }

    if (!wallet.automation_enabled) {
      createAction({ walletId: wallet.id, snapshotId: snapshot.id, ruleId: rule.id, type: action.type, status: "dry_run", idempotencyKey, amount: actual.toString(), details: { targetDays: action.targetDays } });
      appendEvent({ walletId: wallet.id, snapshotId: snapshot.id, type: "topup.dry_run", severity: "warning", message: `Dry-run would deposit ${amountLabel}`, details: { ruleId: rule.id, targetDays: action.targetDays } });
      return `Dry-run：将充值 ${amountLabel}，目标 Runway ${action.targetDays} 天`;
    }

    const record = createAction({ walletId: wallet.id, snapshotId: snapshot.id, ruleId: rule.id, type: action.type, status: "pending", idempotencyKey, amount: actual.toString(), details: { targetDays: action.targetDays } });
    try {
      const hash = await submitTopUp(wallet, actual);
      updateAction(record.id, { txHash: hash });
      const receipt = await waitForTopUp(hash);
      if (receipt.status !== "success") throw new Error("Top-up transaction reverted");
      updateAction(record.id, { status: "confirmed", txHash: hash });
      appendEvent({ walletId: wallet.id, snapshotId: snapshot.id, type: "topup.confirmed", severity: "info", message: `Deposited ${amountLabel}`, details: { hash, ruleId: rule.id } });
      const refreshed = await collectAccount(wallet);
      saveSnapshot(wallet.id, refreshed);
      return `充值成功：${amountLabel}（${hash.slice(0, 10)}…）`;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      updateAction(record.id, { status: "failed", error: message });
      appendEvent({ walletId: wallet.id, snapshotId: snapshot.id, type: "topup.failed", severity: "critical", message, details: { ruleId: rule.id, amount: actual.toString() } });
      return `充值失败：${message}`;
    }
  }
}
