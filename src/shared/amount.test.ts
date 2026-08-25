import { describe, expect, it } from "vitest";
import { calculateTopUp, formatDecimal, parseDecimal } from "./amount.js";

describe("decimal money", () => {
  it("round-trips 18-decimal amounts without floating point", () => {
    const value = parseDecimal("123456789.000000000000000001");
    expect(value).toBe(123456789000000000000000001n);
    expect(formatDecimal(value)).toBe("123456789.000000000000000001");
  });

  it("rejects precision beyond token decimals", () => {
    expect(() => parseDecimal("1.0000000000000000001")).toThrow(/decimal places/);
  });
});

describe("top-up formula", () => {
  it("applies needed, per-action, daily and wallet reserve caps", () => {
    const result = calculateTopUp({
      targetDays: "45",
      debt: parseDecimal("1"),
      lockupRatePerEpoch: parseDecimal("0.0001"),
      availableFunds: parseDecimal("2"),
      maxPerAction: parseDecimal("5"),
      remainingDaily: parseDecimal("3"),
      walletBalance: parseDecimal("10"),
      walletReserve: parseDecimal("1"),
    });
    expect(result).toBe(parseDecimal("3"));
  });

  it("never spends the configured wallet reserve", () => {
    const result = calculateTopUp({
      targetDays: "90", debt: 0n, lockupRatePerEpoch: parseDecimal("0.001"), availableFunds: 0n,
      maxPerAction: parseDecimal("100"), remainingDaily: parseDecimal("100"), walletBalance: parseDecimal("1.5"), walletReserve: parseDecimal("1"),
    });
    expect(result).toBe(parseDecimal("0.5"));
  });
});
