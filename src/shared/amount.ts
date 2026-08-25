export const WAD = 10n ** 18n;
export const EPOCHS_PER_DAY = 2_880n;
export const EPOCHS_PER_MONTH = EPOCHS_PER_DAY * 30n;
export const MAX_UINT256 = (1n << 256n) - 1n;

export function parseDecimal(value: string, decimals = 18): bigint {
  if (!/^-?\d+(\.\d+)?$/.test(value.trim())) {
    throw new Error(`Invalid decimal value: ${value}`);
  }
  const negative = value.startsWith("-");
  const normalized = negative ? value.slice(1) : value;
  const [whole, fraction = ""] = normalized.split(".");
  if (fraction.length > decimals) {
    throw new Error(`Too many decimal places: expected at most ${decimals}`);
  }
  const amount = BigInt(whole) * 10n ** BigInt(decimals) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals));
  return negative ? -amount : amount;
}

export function formatDecimal(value: bigint, decimals = 18, precision = decimals): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = absolute / base;
  const fraction = absolute % base;
  if (precision === 0) return `${negative ? "-" : ""}${whole}`;
  const rendered = fraction.toString().padStart(decimals, "0").slice(0, precision).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${rendered ? `.${rendered}` : ""}`;
}

export function minBigInt(...values: bigint[]): bigint {
  if (values.length === 0) throw new Error("minBigInt requires at least one value");
  return values.reduce((minimum, value) => value < minimum ? value : minimum);
}

export function maxBigInt(...values: bigint[]): bigint {
  if (values.length === 0) throw new Error("maxBigInt requires at least one value");
  return values.reduce((maximum, value) => value > maximum ? value : maximum);
}

export function epochsToDaysWad(epochs: bigint): bigint {
  return epochs >= MAX_UINT256 ? MAX_UINT256 : epochs * WAD / EPOCHS_PER_DAY;
}

export function calculateTopUp(params: {
  targetDays: string;
  debt: bigint;
  lockupRatePerEpoch: bigint;
  availableFunds: bigint;
  maxPerAction: bigint;
  remainingDaily: bigint;
  walletBalance: bigint;
  walletReserve: bigint;
}): bigint {
  const targetEpochs = parseDecimal(params.targetDays, 0) * EPOCHS_PER_DAY;
  const needed = maxBigInt(0n, params.debt + params.lockupRatePerEpoch * targetEpochs - params.availableFunds);
  const spendableWalletBalance = maxBigInt(0n, params.walletBalance - params.walletReserve);
  return minBigInt(needed, params.maxPerAction, params.remainingDaily, spendableWalletBalance);
}
