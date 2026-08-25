---
name: Filecoin Budget Guard
description: A live protection relay board for explainable Filecoin budget health and constrained automation.
colors:
  graphite-ground: "#071013"
  graphite-surface: "#0a171b"
  relay-line: "#233b42"
  relay-line-hot: "#3a6068"
  instrument-text: "#d9eeee"
  instrument-muted: "#789298"
  energized-cyan: "#32dccd"
  cyan-dim: "#17675f"
  warning-amber: "#ffb454"
  trip-red: "#ff6072"
  safe-green: "#83e57d"
typography:
  display:
    fontFamily: "IBM Plex Sans Condensed, PingFang SC, Microsoft YaHei, sans-serif"
    fontSize: "clamp(32px, 3.8vw, 57px)"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "-0.045em"
  title:
    fontFamily: "IBM Plex Sans Condensed, PingFang SC, Microsoft YaHei, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
  label:
    fontFamily: "SFMono-Regular, Consolas, Liberation Mono, monospace"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.08em"
  instrument:
    fontFamily: "SFMono-Regular, Consolas, Liberation Mono, monospace"
    fontSize: "clamp(62px, 7vw, 112px)"
    fontWeight: 800
    lineHeight: 0.75
    letterSpacing: "-0.04em"
rounded:
  none: "0px"
  indicator: "50%"
spacing:
  xs: "7px"
  sm: "9px"
  md: "14px"
  lg: "18px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.energized-cyan}"
    textColor: "{colors.graphite-ground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 15px"
    height: "39px"
  button-secondary:
    backgroundColor: "{colors.graphite-surface}"
    textColor: "{colors.instrument-text}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 15px"
    height: "39px"
  input:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.instrument-text}"
    rounded: "{rounded.none}"
    padding: "13px 14px"
  relay-panel:
    backgroundColor: "{colors.graphite-surface}"
    textColor: "{colors.instrument-text}"
    rounded: "{rounded.none}"
  decision-evidence:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.instrument-text}"
    rounded: "{rounded.none}"
    padding: "18px"
  status-warning:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.warning-amber}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "4px 6px"
  status-trip:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.trip-red}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "4px 6px"
---

# Design System: Filecoin Budget Guard

## Overview

**Creative North Star: "The Protection Relay Board"**

Filecoin Budget Guard presents budget health as a live protection circuit rather than a collection of detached dashboard cards. The visual world borrows the quiet authority of an electrical substation console: graphite ground, hairline buses, clipped controls, compact instruments, and explicit relay states. Every luminous mark must communicate current, attention, safety, or interruption.

The experience is dense but not noisy. Money flow, runway, debt, policy logic, Guard state, and automation mode form one explainable operating story. The voice is calm, operational, precise, and evidence-led; consequential actions stay adjacent to Dry-run or Live state, and non-color labels always carry the meaning of status.

**Key Characteristics:**

- Graphite relay-board surfaces with hairline structure and almost no decorative curvature.
- Cyan energized buses, amber policy warnings, red trips, and green confirmed-safe states.
- Condensed display headings paired with monospaced instruments and operational labels.
- A dominant runway instrument supported by wallet-to-Pay one-line diagrams.
- A continuous Observe–Decide–Transact–Recover evidence bus anchored to verified storage.
- Compact, auditable density with visible state, hierarchy, and protocol evidence.

## Colors

The palette behaves like an energized control circuit: graphite carries the system, while spectral signals appear only where they encode live state.

### Primary

- **Energized Cyan:** Marks active buses, primary actions, selected navigation, focus, and the dominant runway reading.
- **Dimmed Cyan:** Supports secondary energized structure such as scrollbar thumbs, quiet branches, and low-emphasis circuit accents.

### Secondary

- **Warning Amber:** Identifies policy watch, Dry-run, pending or warning states, and constrained attention without implying failure.

### Tertiary

- **Trip Red:** Indicates Guard blocks, debt, failed or critical states, destructive affordances, and broken circuit branches.
- **Safe Green:** Confirms allowed, healthy, resolved, matched, or online states; it is evidence of safety, not a general accent.

### Neutral

- **Graphite Ground:** The deepest application canvas and the base of controls.
- **Graphite Surface:** The lifted but still flat relay-board layer used for panels, tooltips, and controls.
- **Relay Line:** The default structural border, divider, and grid line.
- **Hot Relay Line:** A brighter neutral edge for interactive or emphasized equipment.
- **Instrument Text:** High-contrast readings and primary content.
- **Instrument Muted:** Labels, units, protocol metadata, and supporting explanations.

### Named Rules

**The Signal Has Meaning Rule.** Cyan means energized or actionable, amber means watched or constrained, red means tripped or dangerous, and green means confirmed safe; never use these colors as decoration.

**The Graphite Majority Rule.** Graphite and neutral linework occupy the overwhelming majority of every surface so signal colors remain legible at a glance.

## Typography

**Display Font:** IBM Plex Sans Condensed (with PingFang SC, Microsoft YaHei, and sans-serif fallbacks)  
**Body Font:** Avenir Next (with PingFang SC, Microsoft YaHei, system-ui, and sans-serif fallbacks)  
**Label/Mono Font:** SFMono-Regular (with Consolas, Liberation Mono, and monospace fallbacks)

**Character:** Condensed display type gives page titles and the login statement the direct authority of equipment labeling. Monospaced type turns values, units, states, identifiers, and policy logic into readable instruments; the humanist body stack keeps Chinese explanatory copy calm and approachable.

### Hierarchy

- **Display:** Bold, tightly tracked, and condensed; use for page-level control-surface titles.
- **Title:** Bold condensed type for wallet, drawer, and panel titles.
- **Body:** Regular humanist sans for explanations and operational prose, with comfortable 1.6–1.8 line-height.
- **Label:** Bold mono with restrained uppercase and tracking for section labels, field labels, states, units, and protocol identifiers.
- **Instrument:** Extra-bold mono with compressed line-height for runway and other singular high-priority readings.

### Named Rules

**The Instrument Test.** If text reports a value, unit, address, protocol state, event type, or machine boundary, set it in the monospaced instrument voice.

**The Operational Minimum Rule.** Operational labels remain readable at 11px or larger; metadata is a control surface, never micro-decoration.

## Layout

Desktop operation uses a narrow fixed control rail (214px) beside a fluid workspace capped at 1560px. A 52px sticky topline keeps network, circuit state, and the persistent Chinese/English language switch visible, while page content uses responsive horizontal padding and an 18px recurring gap between major relay groups. Surfaces prefer explicit grids, aligned rows, and shared borders over independently floating cards.

The first viewport centers the wallet-to-Filecoin-Pay single-line diagram and a dominant runway instrument. Summary metrics form a continuous strip above it; the decision-evidence timeline follows as the causal bridge into trend evidence and recent actions. Wallets, policies, alerts, audit evidence, and system boundaries reuse split workbenches or bordered ledgers rather than generic card mosaics.

The guide route shifts into a reading surface without leaving the relay-board world: a concise project thesis shares the first section with a wallet-to-action circuit, a sticky chapter bus supports wayfinding, sequential setup cells explain activation, and connected operational rows lead directly back into the relevant console pages. Safety constraints and the Guard API example remain explicit evidence, not promotional claims.

The decision-evidence timeline preserves one fixed causal order: Observe, Decide, Transact, Recover. Its verified Synapse storage anchor spans the full board above a connected four-stage horizontal bus. At 1150px the stages become a connected two-by-two grid; at 640px the bus turns vertical, preserving order and evidence instead of collapsing into unrelated cards.

At 1150px, the power board stacks and multi-column banks collapse. At 900px, the control rail becomes an off-canvas drawer and split workbenches become single-column. At 640px, padding tightens, summary metrics become two columns, tap targets grow to 44px, and the SVG one-line diagram is deliberately redrawn as a compact mobile circuit instead of merely shrinking.

**The Shared Bus Rule.** Related readings belong on one bordered strip or one connected circuit; do not scatter them into isolated rounded cards.

**The Causal Bus Rule.** Preserve Observe → Decide → Transact → Recover order and a continuous connector at every breakpoint; reorient the bus rather than replacing the sequence with independent cards.

## Elevation & Depth

The system is flat by default. Depth comes from graphite tonal layering, hairline borders, inset selection rails, translucent overlays, and restrained radial light around energized regions. Shadows are reserved for overlays, focus-like energy, and live indicators; they do not float ordinary panels.

### Shadow Vocabulary

- **Cyan Energy Glow** (`0 0 10px rgba(50,220,205,.55)`): Confirms an energized toggle, bus, or selected live signal.
- **Overlay Separation** (`-30px 0 80px rgba(0,0,0,.35)`): Separates the configuration drawer from the protected workspace.
- **Mobile Rail Separation** (`20px 0 50px rgba(0,0,0,.35)`): Distinguishes the open navigation rail from the mobile workspace.

### Named Rules

**The Flat Relay Rule.** Ordinary panels remain flat and bordered; only overlays or energized state may cast light or shadow.

## Shapes

The form language is orthogonal, engineered, and diagrammatic. Inputs, panels, switches, tables, and chips use square corners. Primary and secondary buttons remain rectangular but clip the upper-right corner by 7px, creating the recurring relay-tab silhouette. Borders are usually one-pixel hairlines; dashed lines indicate simulated, watched, or interrupted flow. Circular geometry is reserved for electrical terminals and tiny status lamps.

**The No Soft Container Rule.** Do not introduce pill controls or softly rounded cards; curvature belongs only to status lamps and circuit terminals.

## Components

### Buttons

- **Shape:** Square relay control with a clipped 7px upper-right corner and a 39px default minimum height.
- **Primary:** Energized cyan fill, graphite text, mono uppercase label, and compact horizontal padding.
- **Hover / Focus:** Primary fill brightens; secondary controls move to cyan border and text. All controls use the global two-pixel cyan focus outline with three-pixel offset.
- **Secondary:** Graphite surface, hot relay border, and instrument text. Active press moves down by one pixel.
- **Compact:** Reduces height to 31px for inline ledger and template actions without shrinking the operational label below 11px.

### Chips

- **Style:** Status and severity tags use square transparent or graphite grounds, one-pixel semantic borders, mono uppercase text, and tight 4px × 6px padding.
- **State:** Amber covers warning, Dry-run, and pending; red covers critical, failed, and skipped; green covers information confirmed as healthy or complete. Labels remain explicit.

### Cards / Containers

- **Corner Style:** Square, with no radius.
- **Background:** Graphite tonal layers with occasional low-opacity cyan or amber wash tied to state.
- **Shadow Strategy:** Flat at rest; follow the Elevation & Depth rules.
- **Border:** One-pixel relay line. Adjacent cells share borders and continuous buses.
- **Internal Padding:** Dense, usually 14–18px; hero instruments and drawers may use 25–30px.

### Inputs / Fields

- **Style:** Square graphite field, one-pixel relay-line stroke, instrument text, and 13px × 14px padding.
- **Focus:** Border energizes to cyan, background lightens slightly, and a three-pixel cyan inset rail appears on the left.
- **Error / Disabled:** Errors use a red left rail plus a low red wash; disabled fields mute text, darken the surface, and use a not-allowed cursor.

### Navigation

- **Style:** The 214px rail uses icon, localized label, and chevron columns. Default items are muted; hover reveals a graphite surface; active state adds cyan text, a cyan left bus, and a cyan-to-transparent wash.
- **Mobile:** The rail moves off-canvas below 900px, opens from a 44px menu control, and keeps the network badge and exit affordance intact.

### Language Switch

- **Placement:** Always visible at the right edge of the sticky topline; the login and boot surfaces carry the same control without moving the primary task.
- **Behavior:** Chinese and English update immediately, persist in local storage, update the document language, and localize date formatting. Protocol identifiers, addresses, action types, and JSON DSL fields remain English.
- **Shape:** Two connected 44px targets share one relay border. The active language uses energized cyan fill; the inactive language stays graphite and receives the standard focus treatment.

### Project Guide

- **Structure:** Project overview, sequential quick start, daily operations, safety boundaries, and Guard API integration are readable in one route with anchor navigation.
- **Wayfinding:** The sticky chapter bus sits below the global topline, while in-product links open wallets, policies, Discord, and audit without breaking the authenticated shell.
- **Responsive:** The overview circuit redraws from a horizontal bus into a vertical mobile sequence. Setup cells and safety rows collapse to one column without shrinking operational copy.

### Decision Evidence Timeline

- **Structure:** One full-width Synapse storage anchor feeds four connected stages—Observe, Decide, Transact, Recover—inside a single square relay panel. The anchor exposes PieceCID, provider-copy count, and commit links when present.
- **Observe:** Show the real burn rate, the threshold comparator, and the consecutive-sample count as explicit evidence; a threshold without its sample gate is incomplete.
- **Decide:** Record the same-value Dry-run outcome and make clear that no signing occurred.
- **Transact:** Pair the confirmed `depositWithPermit` amount and transaction link with the exact `automation.enabled` timestamp. Historical enablement and current automation state are separate facts; a completed loop may correctly report a safe current Dry-run state.
- **Recover:** Show the fresh post-transaction runway reading and timestamp that prove the policy threshold was cleared.
- **Responsive and Language:** Keep four horizontal stages on wide screens, two-by-two at the intermediate breakpoint, and one vertical bus on mobile. Titles and explanations localize between Chinese and English; protocol identifiers, hashes, action names, values, and states remain stable evidence.

**The Verified Loop Rule.** Award the verified seal only when the same loop contains a storage confirmation, Dry-run action, timestamped automation enablement, confirmed transaction, and completed recovery sample; partial evidence remains awaiting.

### Runway Instrument

The signature instrument pairs an oversized mono day count with a cyan-to-amber-to-red linear scale, a plain-language policy explanation, and a critical red state. It is always visually dominant within the power board and never separated from the money-flow circuit it summarizes.

### Protection Circuit

The wallet, permit relay, Filecoin Pay terminal, policy branch, and Guard breaker form one connected single-line diagram. Animated cyan dashes show energized flow; red dashed branches and an open breaker arm show trip state. The mobile version preserves the same topology through a purpose-built grid of labeled nodes.

### Automation Switch

The switch lives inside a labeled mode block that says `DRY-RUN` or `LIVE AUTOMATION` and explains the signing consequence. Enabling Live requires explicit confirmation. The track is square and bordered; the cyan thumb glow appears only in the enabled state.

## Do's and Don'ts

### Do:

- **Do** connect money, policy, and safety state through shared linework and explicit topology.
- **Do** keep Dry-run or Live automation state adjacent to any action that can sign or move funds.
- **Do** pair every semantic color with a text label, icon, line style, or breaker geometry.
- **Do** keep protocol identifiers, units, values, and evidence in the monospaced instrument voice.
- **Do** show the threshold comparator and consecutive-sample count together in the Observe stage.
- **Do** distinguish the timestamped automation-enable event from the current Live or safely returned Dry-run state.
- **Do** redraw complex control diagrams for mobile when shrinking would destroy their meaning.
- **Do** respect visible keyboard focus, WCAG AA contrast, and the reduced-motion fallback.

### Don't:

- **Don't** turn budget health into a generic grid of rounded dashboard cards.
- **Don't** use cyan, amber, red, or green as arbitrary decoration or brand confetti.
- **Don't** hide automation mode, Guard state, debt, or network context behind secondary navigation.
- **Don't** use shadow to float ordinary surfaces above the relay board.
- **Don't** shrink operational metadata below the established readable floor.
- **Don't** imply safety through color alone or present irreversible action without explicit consequence copy.
- **Don't** mark a decision loop verified unless storage, Dry-run, automation enablement, confirmed transaction, and recovery evidence are all present.
