# Filecoin Budget Guard — Product Context

## Product

- Working name: Filecoin Budget Guard.
- Platform: local-first web application served by one Node.js process.
- Purpose: monitor Filecoin Onchain Cloud payment health on Calibration, apply auditable budget policies, alert operators, safely top up Filecoin Pay, and expose a fail-closed Guard API to integrated storage applications.
- Primary users: developers, hackathon judges, and small infrastructure/treasury operators managing one or more Filecoin Calibration wallets.
- Operating context: a single local administrator, multiple testnet wallets, Discord notifications, and connected applications that voluntarily enforce Guard decisions.

## Positioning

Filecoin Budget Guard is an explainable control plane for autonomous storage spending. It turns Filecoin Pay account health into a visible runway model and a constrained policy engine. Every automated decision is reproducible from a stored snapshot, policy version, and audit event.

## Confirmed Capabilities

- Calibration only (chain ID `314159`), with configurable RPC endpoint.
- Automatic dry-run import of `CALIBRATION_WALLET_*_PRIVATE_KEY` variables, plus full WebUI CRUD using expected addresses and environment-variable references.
- Synapse account monitoring, wallet token balances, 90-day snapshots, health/degraded state, and trend reporting.
- Versioned JSON policy DSL with nested conditions, consecutive-sample requirements, cooldowns, recovery actions, and simulation.
- Alert Only, Balanced Guardian, and Conservative Treasury templates.
- Discord alerts, `depositWithPermit()` runway top-ups, and Guard allow/block state.
- Dry-run by default; automation requires an explicit administrator action.
- Chinese/English WebUI with a persistent top-level language switch, English protocol identifiers, and an integrated bilingual project and operations guide, plus REST API, scheduler, SQLite, and static assets in one Node process.
- Secrets remain in environment variables and are never returned by the UI/API.

## Constraints and Non-goals

- No Filecoin Mainnet support in v1.
- No withdrawal, Rail termination, active settlement, or Operator allowance mutation.
- Guard only constrains applications that call the Guard API.
- Money is represented as decimal strings at boundaries and `bigint` internally; JavaScript floating-point money is forbidden.
- No containers; Node.js 22 is the target runtime.

## Brand and Experience Commitments

- Tone: operational, calm, precise, and evidence-led—never speculative or casino-like.
- Visual character: dark observability console with luminous Filecoin-blue signals, restrained spectral gradients, strong chart presence, and explicit safety states.
- The main demo moment is the transition from deteriorating runway to policy evaluation, Guard blocking, dry-run/top-up action, and recovery.
- Safety state and automation mode must remain visible near any consequential action.
- WCAG AA contrast, keyboard navigation, visible focus, reduced-motion support, and clear non-color status labels are required.

## Product Principles

1. Chain truth over inferred state.
2. Explain every decision from snapshot to action.
3. Default to dry-run and fail closed when observations are stale.
4. Keep secrets outside persisted application data.
5. Prefer constrained policy primitives over arbitrary code.
6. Make the financial system legible at a glance, then inspectable in depth.

## Evidence on Hand

- Official Filecoin Onchain Cloud / Filecoin Pay documentation supplied by the user.
- No production customer claims, historic production metrics, brand assets, or external design system were supplied.

## Inferred for This Build

- The hackathon demo should ship with an explicit demo-data mode so the full policy lifecycle is visible without exposing a funded private key.
- The WebUI should use a compact desktop operations layout and remain fully usable on mobile.
- “Filecoin Budget Guard” is treated as the working product name until the user supplies another name.
