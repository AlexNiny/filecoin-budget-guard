import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./api.js";
import { MonitorScheduler } from "./scheduler.js";

class FakeScheduler extends MonitorScheduler {
  override health() { return { running: true, startedAt: Date.now(), activeWalletLocks: 0, scheduledWallets: 0 }; }
  override schedule() {}
  override async pollNow() { return { skipped: true, reason: "mocked" }; }
}

describe("REST API safety boundaries", () => {
  let app: FastifyInstance;
  let cookie = "";
  let walletId = "";

  beforeAll(async () => {
    ({ app } = await buildApp(new FakeScheduler()));
    const login = await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { password: "admin" } });
    expect(login.statusCode).toBe(200);
    const setCookie = login.headers["set-cookie"]!;
    cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie).split(";")[0];
  });

  afterAll(async () => { await app.close(); });

  it("requires an administrator session for configuration APIs", async () => {
    const response = await app.inject({ method: "GET", url: "/api/v1/wallets" });
    expect(response.statusCode).toBe(401);
  });

  it("creates Calibration wallets in dry-run mode and never returns a secret", async () => {
    const address = `0x${randomBytes(20).toString("hex")}`;
    const response = await app.inject({
      method: "POST", url: "/api/v1/wallets", headers: { cookie },
      payload: { name: "Integration Wallet", address, privateKeyEnv: "INTEGRATION_PRIVATE_KEY", pollIntervalSeconds: 30, gasReserveTfil: "0.05" },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json();
    walletId = body.wallet.id;
    expect(body.wallet.chainId).toBe(314159);
    expect(body.wallet.automationEnabled).toBe(false);
    expect(body.wallet.privateKey).toEqual({ reference: "INTEGRATION_PRIVATE_KEY", configured: false, matches: null });
    expect(JSON.stringify(body)).not.toContain("0xprivate");
  });

  it("refuses live automation without a resolvable matching key", async () => {
    const response = await app.inject({ method: "PATCH", url: `/api/v1/wallets/${walletId}`, headers: { cookie }, payload: { automationEnabled: true } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("valid_private_key_required");
  });

  it("fails Guard closed when no fresh snapshot exists and uses an independent token", async () => {
    const unauthorized = await app.inject({ method: "GET", url: `/api/v1/guard/wallets/${walletId}`, headers: { cookie } });
    expect(unauthorized.statusCode).toBe(401);
    const response = await app.inject({ method: "GET", url: `/api/v1/guard/wallets/${walletId}`, headers: { authorization: "Bearer vitest-guard-token" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().allowed).toBe(false);
    expect(response.json().reason).toMatch(/failed closed/i);
  });
});
