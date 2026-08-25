import { Synapse } from "@filoz/synapse-sdk";
import { calibration } from "@filoz/synapse-core/chains";
import { createPublicClient, getAddress, http, isAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { parseDecimal } from "../src/shared/amount.js";

const rpcUrl = process.env.CALIBRATION_RPC_URL ?? "https://api.calibration.node.glif.io/rpc/v1";
const addressValue = process.env.SMOKE_WALLET_ADDRESS;
if (!addressValue || !isAddress(addressValue)) throw new Error("Set SMOKE_WALLET_ADDRESS to a dedicated Calibration EVM address");
const address = getAddress(addressValue);
const transport = http(rpcUrl, { timeout: 15_000, retryCount: 2 });
const client = createPublicClient({ chain: calibration, transport });
const chainId = await client.getChainId();
if (chainId !== 314_159) throw new Error(`Refusing non-Calibration RPC chain ID ${chainId}`);

const readOnly = Synapse.create({ account: address, chain: calibration, transport, source: "filecoin-budget-guard-smoke" });
const [summary, walletUsdfc, walletTfil] = await Promise.all([
  readOnly.payments.accountSummary(),
  readOnly.payments.walletBalance({ token: "USDFC" }),
  client.getBalance({ address }),
]);

console.log(JSON.stringify({
  chainId,
  address,
  epoch: summary.epoch.toString(),
  funds: summary.funds.toString(),
  availableFunds: summary.availableFunds.toString(),
  debt: summary.debt.toString(),
  runwayInEpochs: summary.runwayInEpochs.toString(),
  walletUsdfc: walletUsdfc.toString(),
  walletTfil: walletTfil.toString(),
}, null, 2));

if (process.env.SMOKE_WRITE !== "1") {
  console.log("Read-only Calibration smoke test passed. No transaction was signed.");
  process.exit(0);
}

const key = process.env.SMOKE_PRIVATE_KEY;
if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("SMOKE_WRITE=1 requires SMOKE_PRIVATE_KEY for a dedicated test wallet");
const account = privateKeyToAccount(key as Hex);
if (getAddress(account.address) !== address) throw new Error("SMOKE_PRIVATE_KEY does not match SMOKE_WALLET_ADDRESS");
const amount = parseDecimal(process.env.SMOKE_AMOUNT_USDFC ?? "0.01");
const signer = Synapse.create({ account, chain: calibration, transport, source: "filecoin-budget-guard-smoke" });
const hash = await signer.payments.depositWithPermit({ amount, token: "USDFC" });
console.log(`Submitted ${hash}; waiting for confirmation…`);
const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 180_000 });
if (receipt.status !== "success") throw new Error(`Smoke transaction ${hash} reverted`);
console.log(`Write smoke test passed: https://calibration.filfox.info/en/tx/${hash}`);
