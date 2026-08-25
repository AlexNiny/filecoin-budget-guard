import { Synapse } from "@filoz/synapse-sdk";
import { calibration } from "@filoz/synapse-core/chains";
import { formatUnits, getAddress, http, parseUnits, type Hash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { collectAccount } from "../src/server/filecoin.js";
import { config, resolveSecret } from "../src/server/config.js";
import { migrateDatabase } from "../src/server/db/index.js";
import { appendEvent, getWallet, listWallets, saveSnapshot } from "../src/server/repository.js";

type Mode = "preview" | "run" | "status";

const mode = (process.argv[2] ?? "preview") as Mode;
if (!["preview", "run", "status"].includes(mode)) {
  throw new Error("Usage: npm run demo:storage -- preview|run|status [walletId]");
}

migrateDatabase();

const requestedWalletId = process.argv[3];
const selectedWallet = requestedWalletId ? getWallet(requestedWalletId) : listWallets()[0];
if (!selectedWallet) throw new Error("No configured Calibration wallet was found");
const wallet = selectedWallet;
if (!wallet.private_key_env) throw new Error(`Wallet ${wallet.name} has no private-key environment reference`);

const privateKey = resolveSecret(wallet.private_key_env);
if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
  throw new Error(`Private-key reference ${wallet.private_key_env} cannot be resolved`);
}

const account = privateKeyToAccount(privateKey as Hex);
if (getAddress(account.address) !== getAddress(wallet.address)) {
  throw new Error("Configured private key does not match the monitored wallet");
}

if (config.chainId !== calibration.id) throw new Error(`Refusing non-Calibration chain ${config.chainId}`);

const synapse = Synapse.create({
  account,
  chain: calibration,
  transport: http(config.rpcUrl, { timeout: 30_000, retryCount: 2 }),
  source: "filecoin-budget-guard",
});

const payloadText = [
  "Filecoin Budget Guard / Cycle 4 canonical demo artifact",
  `wallet=${wallet.address}`,
  "This small public test artifact anchors an autonomous storage-budget decision on Calibration.",
].join("\n");
const minimumPayloadBytes = 16 * 1024;
const encoded = new TextEncoder().encode(payloadText);
const payload = new Uint8Array(Math.max(minimumPayloadBytes, encoded.byteLength));
payload.set(encoded);
payload.fill(0x2e, encoded.byteLength);

function safeJson(value: unknown) {
  return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item, 2);
}

function costSummary(costs: Awaited<ReturnType<typeof synapse.storage.prepare>>["costs"]) {
  return {
    depositNeeded: costs.depositNeeded.toString(),
    depositNeededUsdfc: formatUnits(costs.depositNeeded, 18),
    needsFwssMaxApproval: costs.needsFwssMaxApproval,
    ready: costs.ready,
    rates: {
      perEpoch: costs.rates.perEpoch.toString(),
      perMonth: costs.rates.perMonth.toString(),
      perMonthUsdfc: formatUnits(costs.rates.perMonth, 18),
    },
    fees: {
      createDataSetFee: costs.fees.createDataSetFee.toString(),
      addPiecesFee: costs.fees.addPiecesFee.toString(),
      total: costs.fees.total.toString(),
      totalUsdfc: formatUnits(costs.fees.total, 18),
    },
    lockups: {
      lifecycle: costs.lockups.lifecycleLockup.toString(),
      streaming: costs.lockups.streamingLockup.toString(),
      total: costs.lockups.total.toString(),
      totalUsdfc: formatUnits(costs.lockups.total, 18),
    },
  };
}

async function readStatus() {
  const snapshot = await collectAccount(wallet);
  console.log(safeJson({
    mode: "status",
    network: "calibration",
    chainId: config.chainId,
    wallet: { id: wallet.id, name: wallet.name, address: wallet.address },
    snapshot: {
      funds: formatUnits(BigInt(snapshot.funds), 18),
      availableFunds: formatUnits(BigInt(snapshot.available_funds), 18),
      debt: formatUnits(BigInt(snapshot.debt), 18),
      ratePerEpoch: snapshot.lockup_rate_per_epoch,
      ratePerMonth: formatUnits(BigInt(snapshot.lockup_rate_per_month), 18),
      runwayInEpochs: snapshot.runway_in_epochs,
      runwayInfinite: Boolean(snapshot.runway_infinite),
      walletUsdfc: formatUnits(BigInt(snapshot.wallet_usdfc), 18),
      walletTfil: formatUnits(BigInt(snapshot.wallet_tfil), 18),
      epoch: snapshot.epoch,
    },
  }));
}

if (mode === "status") {
  await readStatus();
  process.exit(0);
}

const contexts = await synapse.storage.createContexts({
  copies: 2,
  metadata: {
    application: "Filecoin Budget Guard",
    purpose: "Cycle 4 autonomous budget demo",
  },
});
const preparation = await synapse.storage.prepare({
  context: contexts,
  dataSize: BigInt(payload.byteLength),
  extraRunwayEpochs: 0n,
  bufferEpochs: 0n,
});
const preview = {
  mode,
  network: "calibration",
  chainId: config.chainId,
  wallet: { id: wallet.id, name: wallet.name, address: wallet.address },
  payload: { bytes: payload.byteLength, copies: contexts.length },
  providers: contexts.map((context) => ({ id: context.provider.id.toString(), dataSetId: context.dataSetId?.toString() ?? null })),
  costs: costSummary(preparation.costs),
};
console.log(safeJson(preview));

if (mode === "preview") process.exit(0);

const maximumPrepareDeposit = parseUnits(process.env.DEMO_MAX_PREPARE_DEPOSIT_USDFC ?? "5", 18);
if (preparation.costs.depositNeeded > maximumPrepareDeposit) {
  throw new Error(`Refusing prepare deposit ${formatUnits(preparation.costs.depositNeeded, 18)} tUSDFC above DEMO_MAX_PREPARE_DEPOSIT_USDFC`);
}

let prepareHash: Hash | null = null;
if (preparation.transaction) {
  const executed = await preparation.transaction.execute({ onHash: (hash) => { prepareHash = hash; } });
  prepareHash = executed.hash;
  appendEvent({
    walletId: wallet.id,
    type: "storage.prepare.confirmed",
    severity: "info",
    message: `Storage account prepared with ${formatUnits(preparation.costs.depositNeeded, 18)} tUSDFC`,
    details: { hash: prepareHash, ...costSummary(preparation.costs), payloadBytes: payload.byteLength, copies: contexts.length },
  });
}

const commitHashes: Hash[] = [];
const result = await synapse.storage.upload(payload, {
  contexts,
  pieceMetadata: {
    filename: "filecoin-budget-guard-cycle-4.txt",
    contentType: "text/plain",
  },
  callbacks: {
    onPiecesAdded: (hash) => { commitHashes.push(hash as Hash); },
  },
});

appendEvent({
  walletId: wallet.id,
  type: "storage.upload.confirmed",
  severity: result.complete ? "info" : "warning",
  message: `Canonical demo artifact stored on ${result.copies.length}/${contexts.length} providers`,
  details: {
    pieceCid: result.pieceCid.toString(),
    size: result.size,
    complete: result.complete,
    prepareHash,
    commitHashes,
    copies: result.copies.map((copy) => ({
      providerId: copy.providerId.toString(),
      dataSetId: copy.dataSetId.toString(),
      pieceId: copy.pieceId.toString(),
      role: copy.role,
      retrievalUrl: copy.retrievalUrl,
    })),
    failedAttempts: result.failedAttempts,
  },
});

const refreshed = saveSnapshot(wallet.id, await collectAccount(wallet));
appendEvent({
  walletId: wallet.id,
  snapshotId: refreshed.id,
  type: "storage.rate.observed",
  severity: BigInt(refreshed.lockup_rate_per_epoch) > 0n ? "info" : "critical",
  message: BigInt(refreshed.lockup_rate_per_epoch) > 0n
    ? `Active storage rate observed at ${formatUnits(BigInt(refreshed.lockup_rate_per_month), 18)} tUSDFC/month`
    : "Upload completed but Filecoin Pay rate is still zero",
  details: {
    pieceCid: result.pieceCid.toString(),
    ratePerEpoch: refreshed.lockup_rate_per_epoch,
    ratePerMonth: refreshed.lockup_rate_per_month,
    runwayInEpochs: refreshed.runway_in_epochs,
  },
});

console.log(safeJson({
  result: {
    prepareHash,
    commitHashes,
    pieceCid: result.pieceCid.toString(),
    complete: result.complete,
    copies: result.copies.length,
    snapshotId: refreshed.id,
    fundsUsdfc: formatUnits(BigInt(refreshed.funds), 18),
    availableUsdfc: formatUnits(BigInt(refreshed.available_funds), 18),
    ratePerMonthUsdfc: formatUnits(BigInt(refreshed.lockup_rate_per_month), 18),
    runwayInEpochs: refreshed.runway_in_epochs,
  },
}));
