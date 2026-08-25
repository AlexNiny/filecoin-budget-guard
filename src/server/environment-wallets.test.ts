import { afterEach, describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { deleteWallet, listWallets } from "./repository.js";
import { discoverEnvironmentWallets, syncEnvironmentWallets } from "./environment-wallets.js";

const privateKey = `0x${"11".repeat(32)}` as `0x${string}`;
const reference = "CALIBRATION_WALLET_AUTOMATED_TEST_PRIVATE_KEY";

afterEach(() => {
  for (const wallet of listWallets()) {
    if (wallet.private_key_env === reference) deleteWallet(wallet.id);
  }
});

describe("local environment wallet discovery", () => {
  it("derives a wallet without returning its private key", () => {
    const candidates = discoverEnvironmentWallets({ [reference]: privateKey });
    expect(candidates).toEqual([{
      valid: true,
      reference,
      alias: "AUTOMATED_TEST",
      address: privateKeyToAccount(privateKey).address,
    }]);
    expect(JSON.stringify(candidates)).not.toContain(privateKey);
  });

  it("imports a configured wallet once and keeps automation disabled", () => {
    const first = syncEnvironmentWallets({ [reference]: privateKey });
    const second = syncEnvironmentWallets({ [reference]: privateKey });

    expect(first.imported).toHaveLength(1);
    expect(first.imported[0]).toMatchObject({
      name: "Automated Test · ENV",
      private_key_env: reference,
      automation_enabled: 0,
      status: "pending",
    });
    expect(second.imported).toHaveLength(0);
    expect(second.unchanged).toHaveLength(1);
    expect(listWallets().filter((wallet) => wallet.private_key_env === reference)).toHaveLength(1);
  });

  it("rejects invalid key material without exposing it", () => {
    const candidates = discoverEnvironmentWallets({ [reference]: "not-a-private-key" });
    expect(candidates).toEqual([{
      valid: false,
      reference,
      error: "Environment variable is not a valid 32-byte 0x private key",
    }]);
    expect(JSON.stringify(candidates)).not.toContain("not-a-private-key");
  });
});
