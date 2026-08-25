import { config } from "./config.js";
import { collectAccount, findReceipt } from "./filecoin.js";
import { sendDiscord } from "./notifier.js";
import { PolicyEngine } from "./policy-engine.js";
import {
  appendEvent,
  cleanupSnapshots,
  getWallet,
  listWallets,
  pendingActions,
  recordFailure,
  saveSnapshot,
  updateAction,
  type WalletRow,
} from "./repository.js";

export class MonitorScheduler {
  private timer?: NodeJS.Timeout;
  private readonly locks = new Set<string>();
  private readonly nextRuns = new Map<string, number>();
  private readonly engine = new PolicyEngine();
  private startedAt = 0;
  private lastCleanupAt = 0;

  async start() {
    this.startedAt = Date.now();
    await this.recoverPendingTransactions();
    for (const wallet of listWallets()) this.nextRuns.set(wallet.id, Date.now() + Math.floor(Math.random() * 1_500));
    this.timer = setInterval(() => void this.tick(), 1_000);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  health() {
    return {
      running: Boolean(this.timer),
      startedAt: this.startedAt || null,
      activeWalletLocks: this.locks.size,
      scheduledWallets: this.nextRuns.size,
    };
  }

  schedule(walletId: string, delayMs = 0) {
    this.nextRuns.set(walletId, Date.now() + delayMs);
  }

  async pollNow(walletId: string) {
    const wallet = getWallet(walletId);
    if (!wallet) throw new Error("Wallet not found");
    return this.pollWallet(wallet);
  }

  private async tick() {
    const now = Date.now();
    for (const wallet of listWallets()) {
      const next = this.nextRuns.get(wallet.id) ?? 0;
      if (next <= now) {
        const jitter = Math.floor(Math.random() * 3_000);
        this.nextRuns.set(wallet.id, now + wallet.poll_interval_seconds * 1_000 + jitter);
        void this.pollWallet(wallet);
      }
    }
    if (now - this.lastCleanupAt > 86_400_000) {
      this.lastCleanupAt = now;
      const removed = cleanupSnapshots(now - config.snapshotRetentionDays * 86_400_000);
      if (removed > 0) appendEvent({ type: "snapshots.retention", severity: "info", message: `Removed ${removed} expired snapshots` });
    }
  }

  private async pollWallet(wallet: WalletRow) {
    if (this.locks.has(wallet.id)) return { skipped: true, reason: "wallet-busy" };
    this.locks.add(wallet.id);
    try {
      const input = await collectAccount(wallet);
      const snapshot = saveSnapshot(wallet.id, input);
      appendEvent({ walletId: wallet.id, snapshotId: snapshot.id, type: "snapshot.collected", severity: "info", message: `Collected account summary at epoch ${snapshot.epoch}` });
      await this.engine.evaluate(getWallet(wallet.id) ?? wallet, snapshot);
      return { skipped: false, snapshot };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const result = recordFailure(wallet.id, message);
      appendEvent({ walletId: wallet.id, type: "snapshot.failed", severity: result.degraded ? "critical" : "warning", message, details: { consecutiveFailures: result.failures } });
      if (result.failures === 3) {
        try {
          await sendDiscord(wallet, undefined, { severity: "critical", title: "RPC 连续失败，钱包已降级", lines: [`连续失败：${result.failures} 次`, "RPC 失败期间策略动作已暂停"] });
        } catch (notifyError) {
          appendEvent({ walletId: wallet.id, type: "discord.failed", severity: "critical", message: notifyError instanceof Error ? notifyError.message : String(notifyError) });
        }
      }
      return { skipped: false, error: message };
    } finally {
      this.locks.delete(wallet.id);
    }
  }

  private async recoverPendingTransactions() {
    for (const action of pendingActions()) {
      if (!action.tx_hash) {
        updateAction(action.id, { status: "failed", error: "Service restarted before a transaction hash was recorded; idempotency key remains reserved" });
        appendEvent({ walletId: action.wallet_id, snapshotId: action.snapshot_id, type: "topup.recovered_failed", severity: "critical", message: "Pending top-up had no transaction hash after restart" });
        continue;
      }
      try {
        const receipt = await findReceipt(action.tx_hash as `0x${string}`);
        if (!receipt) continue;
        const status = receipt.status === "success" ? "confirmed" : "failed";
        updateAction(action.id, { status, error: status === "failed" ? "Recovered transaction reverted" : null });
        appendEvent({ walletId: action.wallet_id, snapshotId: action.snapshot_id, type: `topup.recovered_${status}`, severity: status === "confirmed" ? "info" : "critical", message: `Recovered pending transaction ${action.tx_hash}` });
      } catch (error) {
        appendEvent({ walletId: action.wallet_id, snapshotId: action.snapshot_id, type: "topup.recovery_error", severity: "warning", message: error instanceof Error ? error.message : String(error) });
      }
    }
  }
}
