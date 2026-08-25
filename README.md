<p align="center">
  <img src="./public/assets/filecoin-budget-guard-logo.png" width="260" alt="Filecoin Budget Guard cyber guardian logo" />
</p>

<h1 align="center">Filecoin Budget Guard</h1>

<p align="center"><strong>Keep storage budgets inside the line.</strong></p>

<p align="center">
  A local-first control plane for monitoring Filecoin Pay runway, enforcing auditable budget policies, issuing alerts, and safely automating Calibration wallet top-ups.
</p>

Filecoin Budget Guard turns Filecoin Onchain Cloud payment health into an explainable protection circuit. It monitors multiple Filecoin Calibration wallets, records Filecoin Pay account health, evaluates constrained JSON policies, sends Discord alerts, performs limited `depositWithPermit()` top-ups, and exposes a fail-closed Guard API for integrated storage applications.

> Built for Filecoin Calibration only. New wallets always begin in Dry-run mode.

## Why It Exists

Storage applications need more than a wallet balance. They need to understand debt, locked funds, burn rate, available funds, and how long the current budget can sustain active storage workloads.

Filecoin Budget Guard combines those signals into one operational workflow:

1. Collect Filecoin Pay account and wallet state every 30 seconds.
2. Calculate runway and gross coverage without floating-point money arithmetic.
3. Evaluate a versioned, auditable policy DSL.
4. Alert, plan or execute a constrained top-up, and update Guard state.
5. Record every observation and decision in SQLite for later inspection.

## Highlights

- Multi-wallet Filecoin Calibration monitoring through Synapse SDK and viem.
- Automatic Dry-run import of `CALIBRATION_WALLET_*_PRIVATE_KEY` variables.
- Account funds, available funds, debt, lockups, rates, runway, tUSDFC, and tFIL tracking.
- Three built-in policy templates plus editable custom JSON policies.
- Consecutive-sample thresholds, cooldowns, recovery conditions, and action limits.
- Discord alerts with secret URLs kept outside the database.
- Constrained `depositWithPermit()` top-ups with persistent idempotency records.
- Fail-closed Guard API for storage applications that opt into budget enforcement.
- Chinese and English WebUI with dashboards, charts, simulation, audit evidence, and an integrated project guide.
- Local-first single-process deployment with Fastify, React, SQLite, and no container requirement.

## Technology

- Node.js 22 and TypeScript
- Fastify
- React and Vite
- SQLite and Drizzle ORM
- `@filoz/synapse-sdk`
- viem
- ECharts
- Vitest and Playwright

## Quick Start

Node.js 22 or newer is required. Docker is not required.

```bash
npm install
npm run setup
npm run dev
```

`npm run setup` will:

- Generate an administrator password hash, session secret, and independent Guard Token.
- Create a local `.env` file with `0600` permissions.
- Initialize `data/budget-guard.sqlite` in WAL mode.
- Print the one-time administrator password and Guard Token in the terminal.

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). The in-app guide is available at [http://127.0.0.1:8787/guide](http://127.0.0.1:8787/guide).

For a production build:

```bash
npm run build
npm start
```

One Fastify process serves the WebUI, REST API, scheduler, and static assets.

## Configure a Wallet

The network is fixed to Filecoin Calibration with chain ID `314159`. The service rejects Mainnet and other chain IDs at startup.

Private keys are referenced through environment variables and are never stored in SQLite. Add a matching variable to `.env`:

```dotenv
CALIBRATION_WALLET_ALPHA_PRIVATE_KEY=0x...
```

At startup, the service scans `CALIBRATION_WALLET_*_PRIVATE_KEY`, derives each address, and idempotently imports wallets that are not already configured. The alias between `WALLET_` and `_PRIVATE_KEY` becomes the wallet name.

Every automatically imported wallet remains in Dry-run mode. Real transaction signing must be explicitly enabled in the WebUI after checking balances, gas reserve, action limits, and alert configuration.

Set `AUTO_IMPORT_ENV_WALLETS=false` to disable automatic import. Wallets can still be created manually in the WebUI using an expected address and an environment-variable reference.

If a referenced private key is replaced and derives a different address, the service refuses to silently rebind the wallet and writes a critical audit event.

## Configure Discord Alerts

Discord Webhook URLs also stay in environment variables:

```dotenv
DISCORD_BUDGET_ALERTS_WEBHOOK=https://discord.com/api/webhooks/...
```

Create a Discord target in the WebUI using only the variable name, such as `DISCORD_BUDGET_ALERTS_WEBHOOK`. The API returns reference and resolution status, never the complete Webhook URL.

Alerts are sent when a wallet enters an abnormal state, a top-up succeeds or fails, a wallet recovers, or an unresolved incident reaches the six-hour reminder interval.

## Policy Model

Policies are validated `version: 1` JSON documents. They do not execute arbitrary JavaScript.

Conditions support nested `all` and `any` groups with the following operators:

- `lt`
- `lte`
- `eq`
- `gte`
- `gt`

Allowed actions are deliberately constrained:

- `discord.notify`
- `filecoinPay.topUpToRunway`
- `guard.setState`

Built-in templates:

| Template | Top-up behavior | Guard behavior |
| --- | --- | --- |
| Alert Only | No automated top-ups | Alerts only |
| Balanced Guardian | Below 30 days, target 45 days | Block below 3 days or on debt; recover above 7 days |
| Conservative Treasury | Below 60 days, target 90 days | Block below 14 days or on debt; recover above 30 days |

Normal rules require two consecutive matching samples. Debt rules act immediately. Top-ups use a 30-minute default cooldown, while per-action and daily limits prevent policy rules from bypassing treasury constraints.

All monetary values use decimal strings at database and API boundaries and `bigint` internally. JavaScript floating-point arithmetic is never used for money.

## Top-up Safety

The desired top-up is calculated from debt, the current per-epoch lockup rate, and the target runway. The actual deposit is capped by the smallest of:

- The amount needed to reach the target runway.
- The policy's per-action limit.
- The remaining daily allowance.
- Wallet tUSDFC balance after the configured reserve.

No transaction is sent when tFIL is below the gas reserve, tUSDFC is insufficient, the amount is below the minimum deposit, or the daily limit has been exhausted. The system records a critical event instead.

Pending transactions carry persistent idempotency keys. After a restart, the scheduler reconciles pending transaction hashes before creating another top-up.

## Reproduce the Canonical Calibration Demo

Use a dedicated Calibration wallet only. The storage script derives the configured wallet address, refuses non-Calibration chains, previews costs before signing, and caps the preparation deposit at `5 tUSDFC` by default.

```bash
# Read-only cost preview for two Synapse storage copies
npm run demo:storage -- preview WALLET_ID

# Prepare Filecoin Pay, upload the canonical 16 KiB artifact, and record its PieceCID and commit transactions
npm run demo:storage -- run WALLET_ID

# Read the resulting Filecoin Pay rate and runway without signing
npm run demo:storage -- status WALLET_ID
```

After a real storage rate is active, the budget script creates a versioned `Balanced Guardian Demo / 35→45` policy. It records two matching Dry-run samples, verifies the calculated amount, explicitly enables Automation, executes one capped `depositWithPermit()` top-up, records recovery samples, and returns the wallet to Dry-run for safe presentation.

```bash
npm run demo:budget -- WALLET_ID
```

The live top-up has an additional default hard cap of `0.1 tUSDFC`. Override the preparation or live cap only when intentionally using a dedicated test wallet:

```bash
DEMO_MAX_PREPARE_DEPOSIT_USDFC=1 npm run demo:storage -- run WALLET_ID
DEMO_MAX_LIVE_TOPUP_USDFC=0.05 npm run demo:budget -- WALLET_ID
```

The dashboard renders the evidence from SQLite rather than hardcoded demo values: Synapse storage commits, the low-runway comparison and consecutive samples, the Dry-run amount, the `automation.enabled` event, the confirmed transaction, and the recovered runway must all exist before the loop is marked verified.

## Guard API

Guard uses an independent Bearer Token and does not accept the administrator session cookie.

```bash
curl -H "Authorization: Bearer $GUARD_TOKEN" \
  http://127.0.0.1:8787/api/v1/guard/wallets/WALLET_ID
```

Example response:

```json
{
  "allowed": true,
  "reason": null,
  "observedAt": 1756000000000,
  "expiresAt": 1756000090000,
  "snapshotId": "snapshot-id"
}
```

The endpoint fails closed when the latest snapshot is missing, older than 90 seconds, or the wallet monitor is degraded.

Guard is a cooperative boundary. It can constrain only storage applications that call the API before creating new work. It cannot prevent another system holding the same private key from signing transactions directly.

## REST API

- `/api/v1/auth/*`
- `/api/v1/wallets/*`
- `/api/v1/policies/*` and `/:id/simulate`
- `/api/v1/templates` and `/:id/copy`
- `/api/v1/webhooks/*` and `/:id/test`
- `/api/v1/dashboard`
- `/api/v1/events`
- `/api/v1/actions`
- `/api/v1/system`
- `/api/v1/guard/wallets/:walletId`

## Verification

```bash
npm run check
npm test
npm run build
npm run test:e2e
```

Run the read-only Calibration smoke test with a dedicated address:

```bash
SMOKE_WALLET_ADDRESS=0x... npm run smoke:read
```

The write smoke test must use a dedicated test wallet and requires explicit write opt-in:

```bash
SMOKE_WALLET_ADDRESS=0x... \
SMOKE_PRIVATE_KEY=0x... \
SMOKE_AMOUNT_USDFC=0.01 \
npm run smoke:write
```

The write test calls `depositWithPermit()` and waits for on-chain confirmation. It does not modify Operator allowance.

## Security Model

- The administrator UI listens on `127.0.0.1` by default.
- Authentication uses a password hash and an HttpOnly, SameSite session cookie.
- Private keys, Discord Webhooks, the administrator credential, session secret, and Guard Token remain in environment variables.
- APIs never return private keys or complete Webhook URLs.
- A wallet cannot collect snapshots and sign a transaction concurrently.
- Three consecutive RPC failures mark the wallet degraded and pause policy actions.
- New wallets begin in Dry-run and require explicit administrator confirmation before signing.

## v1 Scope

- Filecoin Calibration only.
- tUSDFC payments and tFIL gas only.
- No withdrawals, Rail termination, active settlement, or Operator allowance mutation.
- Raw snapshots are retained for 90 days.
- Default polling interval is 30 seconds with jitter.
- Production deployment runs as a single Node.js process without containers.

## Official Resources

- [Filecoin Pay Overview](https://docs.filecoin.cloud/core-concepts/filecoin-pay-overview/)
- [Payment Operations](https://docs.filecoin.cloud/developer-guides/payments/payment-operations/)
- [Getting Started](https://docs.filecoin.cloud/getting-started/)
- [Calibration Explorer](https://pay.filecoin.cloud/calibration)
