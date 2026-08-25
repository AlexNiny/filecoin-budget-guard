import { formatDecimal } from "../shared/amount.js";
import { resolveSecret } from "./config.js";
import { appendEvent, getWebhook, type SnapshotRow, type WalletRow } from "./repository.js";
import { explorerAddress, explorerTransaction } from "./filecoin.js";

export type Notification = {
  severity: "info" | "warning" | "critical";
  title: string;
  lines: string[];
  txHash?: string;
};

export async function sendDiscord(wallet: WalletRow, snapshot: SnapshotRow | undefined, notification: Notification, webhookId?: string) {
  const target = getWebhook(webhookId ?? wallet.webhook_id ?? "");
  const common = [
    `钱包：${wallet.name} (${wallet.address.slice(0, 8)}…${wallet.address.slice(-6)})`,
    snapshot?.runway_infinite ? "Runway：∞" : snapshot ? `Runway：${(Number(BigInt(snapshot.runway_in_epochs) / 2_880n)).toLocaleString()} 天` : "Runway：未知",
    snapshot ? `债务：${formatDecimal(BigInt(snapshot.debt), 18, 4)} tUSDFC` : "债务：未知",
    ...notification.lines,
    `账户：${explorerAddress(wallet.address)}`,
    ...(notification.txHash ? [`交易：${explorerTransaction(notification.txHash)}`] : []),
  ];
  const message = `**[${notification.severity.toUpperCase()}] ${notification.title}**\n${common.join("\n")}`;
  if (!target || !target.enabled) {
    appendEvent({ walletId: wallet.id, snapshotId: snapshot?.id, type: "discord.skipped", severity: notification.severity, message: notification.title, details: { reason: "No enabled webhook target", preview: common } });
    return { delivered: false, reason: "No enabled webhook target" };
  }
  const url = resolveSecret(target.secret_env);
  if (!url) {
    appendEvent({ walletId: wallet.id, snapshotId: snapshot?.id, type: "discord.failed", severity: "critical", message: "Discord secret reference cannot be resolved", details: { webhookId: target.id, secretEnv: target.secret_env } });
    return { delivered: false, reason: "Secret reference cannot be resolved" };
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: message, allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Discord webhook returned ${response.status}`);
  appendEvent({ walletId: wallet.id, snapshotId: snapshot?.id, type: "discord.sent", severity: notification.severity, message: notification.title, details: { webhookId: target.id } });
  return { delivered: true };
}
