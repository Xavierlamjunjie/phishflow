---
name: PhishFlow
description: A phishing-response playbook builder that replays a real breach as a race between attacker and defender.
colors:
  surface-sunken: "oklch(0.145 0.005 70)"
  surface-canvas: "oklch(0.17 0.006 70)"
  surface-shell: "oklch(0.205 0.007 70)"
  surface-raised: "oklch(0.235 0.008 70)"
  surface-overlay: "oklch(0.265 0.009 70)"
  surface-hover: "oklch(0.29 0.009 70)"
  border-subtle: "oklch(0.32 0.008 70)"
  border-strong: "oklch(0.52 0.01 70)"
  grid-dot: "oklch(0.33 0.008 70)"
  text-primary: "oklch(0.95 0.012 85)"
  text-secondary: "oklch(0.8 0.012 80)"
  text-tertiary: "oklch(0.68 0.012 80)"
  text-on-accent: "oklch(0.2 0.01 70)"
  accent: "oklch(0.92 0.045 92)"
  accent-hover: "oklch(0.97 0.035 92)"
  accent-wash: "oklch(0.31 0.02 92)"
  phase-da: "oklch(0.76 0.12 240)"
  phase-da-line: "oklch(0.6 0.11 240)"
  phase-da-wash: "oklch(0.29 0.045 240)"
  phase-cer: "oklch(0.76 0.13 330)"
  phase-cer-line: "oklch(0.6 0.12 330)"
  phase-cer-wash: "oklch(0.29 0.05 330)"
  phase-pi: "oklch(0.82 0.085 200)"
  phase-pi-line: "oklch(0.62 0.075 200)"
  phase-pi-wash: "oklch(0.29 0.035 200)"
  status-caught: "oklch(0.8 0.16 150)"
  status-caught-line: "oklch(0.68 0.15 150)"
  status-caught-wash: "oklch(0.29 0.05 150)"
  status-missed: "oklch(0.72 0.17 25)"
  status-missed-line: "oklch(0.64 0.18 25)"
  status-missed-wash: "oklch(0.29 0.06 25)"
  status-too-late: "oklch(0.84 0.14 78)"
  status-too-late-line: "oklch(0.72 0.14 78)"
  status-too-late-wash: "oklch(0.29 0.05 78)"
  status-neutral: "oklch(0.76 0.012 250)"
  status-neutral-line: "oklch(0.56 0.012 250)"
  status-neutral-wash: "oklch(0.28 0.008 250)"
  status-not-reached: "oklch(0.68 0.012 80)"
  status-not-reached-line: "oklch(0.52 0.01 70)"
  edge-idle: "oklch(0.55 0.01 70)"
  edge-taken: "oklch(0.92 0.045 92)"
  pending: "oklch(0.76 0.012 250)"
  pending-line: "oklch(0.56 0.012 250)"
  pending-wash: "oklch(0.28 0.008 250)"
typography:
  outcome:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 720
    lineHeight: "32px"
    letterSpacing: "0.02em"
    fontVariation: "'wdth' 112"
  headline:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 620
    lineHeight: "26px"
  title:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 620
    lineHeight: "22px"
  node-title:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 620
    lineHeight: "20px"
  body:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 420
    lineHeight: "18px"
  meta:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 420
    lineHeight: "16px"
  band-label:
    fontFamily: "Archivo Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 620
    lineHeight: "14px"
    letterSpacing: "0.04em"
    fontVariation: "'wdth' 84"
  data:
    fontFamily: "Red Hat Mono Variable, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 420
    lineHeight: "14px"
    fontFeature: "'tnum' 1, 'zero' 1"
rounded:
  cell: "2px"
  control: "4px"
  node: "4px"
  panel: "6px"
spacing:
  "0-5": "2px"
  "1": "4px"
  "1-5": "6px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.text-on-accent}"
    rounded: "{rounded.control}"
    height: "28px"
    padding: "0 10px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.control}"
    height: "28px"
  button-ghost-hover:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.text-primary}"
  input:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.control}"
    height: "28px"
  technique-cell:
    backgroundColor: "{colors.surface-overlay}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.data}"
    rounded: "{rounded.cell}"
    padding: "0 4px"
  node:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.node}"
    width: "216px"
    height: "124px"
  node-band-da:
    backgroundColor: "{colors.phase-da-wash}"
    textColor: "{colors.phase-da}"
    typography: "{typography.band-label}"
    height: "22px"
  node-footer-caught:
    backgroundColor: "{colors.status-caught-wash}"
    textColor: "{colors.status-caught}"
    typography: "{typography.band-label}"
    height: "24px"
  node-footer-pending:
    backgroundColor: "{colors.pending-wash}"
    textColor: "{colors.pending}"
    typography: "{typography.band-label}"
    height: "24px"
---

# Design System: PhishFlow

> Owner-approved at the Task 9 review (2026-10-30) and now locked. Changes need the owner's explicit approval. Tokens live in `src/styles/tokens.css` (the `--pf-*` custom properties) and are mapped to shadcn, Tailwind `@theme` and React Flow in `src/index.css`. The frontmatter above is normative. If code and this file disagree, the code is wrong.

## Overview

**Creative North Star: "The Matrix Sheet"**

PhishFlow borrows its look from the MITRE ATT&CK matrix that blue-team people read every week: dense square-cut cells, column headers that say where you are, technique IDs set as data, and colour that means coverage. The playbook canvas is the working surface, and every node is a matrix cell. The NIST phase is its column header, the band across the top. The replay result is its coverage mark, the footer and outline along the bottom. Phase on top, verdict at the bottom: the reader always knows which colour answers which question.

The ground is a warm carbon (hue 70), not slate. Ink is bone, not white. Against that neutral warmth, the only saturated marks are results: green caught, red missed, amber too late. The three phases take the cool half of the wheel (azure, orchid, verdigris), so a phase colour can never be mistaken for a verdict. The single accent is bone signal (`accent`). It marks the primary action, the selection, the focus ring and the moving replay token, and nothing else.

Density is an analyst's density, built for a 1440×900 screen-share: 13px body, 11px floor, tabular mono for every time and ID, 4px rhythm, flat tonal layers. Motion only reports state: a node resolves, the token travels an edge, a panel collapses. No load choreography, no glow, no gradients.

**Key Characteristics:**
- Warm carbon ground with bone ink, layered by tone instead of shadow.
- Nodes read like ATT&CK matrix cells: a phase band on top, a status footer at the bottom, technique IDs as square mono cells.
- Every result state is a triplet (ink, line, wash) plus a lucide icon plus a word. Colour is never the only signal.
- One signature move: the **attack-chain strip**, where the case's ATT&CK steps sit as a row of cells that fill with their outcome as the race runs.
- Archivo, using its width axis (condensed for headers, normal for reading, wide for the outcome word), with Red Hat Mono for data.

## Colors

Restrained ground, committed semantics: neutrals tinted warm, with every saturated colour assigned a job.

### Primary
- **Bone Signal** (`accent`): the primary button fill, the selected node ring (2px canvas gap, then 2px bone), the focus ring, the live case clock, the active edge and the replay token. Text on it is `text-on-accent` (14.3:1).

### Secondary: NIST SP 800-61 phases
- **Analysis Azure** (`phase-da`, `-line`, `-wash`): Detection & Analysis (report intake, header analysis, URL analysis, AI triage, human verdict, decision).
- **Containment Orchid** (`phase-cer`, `-line`, `-wash`): Containment, Eradication & Recovery (containment, user notification).
- **Review Verdigris** (`phase-pi`, `-line`, `-wash`): Post-Incident Activity (lessons learned).
- Phases use `wash` for the node's header band and palette group headers, `ink` for the band label, and `line` for the band's bottom rule. The lightness steps (DA 0.76, CER 0.76 at a different hue, PI 0.82) and the band's text label keep them apart under colour-vision deficiency.

### Tertiary: result states (`NodeStatus`)
| State | Ink / Line / Wash | Icon (lucide) | Word |
|---|---|---|---|
| `caught` | `status-caught*`, green | `ShieldCheck` | CAUGHT |
| `neutral` | `status-neutral*`, cool grey | `CircleMinus` | NEUTRAL |
| `missed` | `status-missed*`, red | `ShieldX` | MISSED |
| `too-late` | `status-too-late*`, amber | `ClockAlert` | TOO LATE |
| `not-reached` | `status-not-reached`, tertiary ink; **dashed** `-line`; no wash | `CircleDashed` | NOT REACHED |

Outcome banners alias these: BREACH uses `missed`, CONTAINED uses `too-late` (the chain was stopped, but only after the attacker had logged in), STOPPED uses `caught`.

### Execution states (not results)
- **Running** (`running`, `-wash`, aliases of bone signal): the node the token is in. `Timer` icon, RUNNING, `until T+107`.
- **Pending** (`pending`, `-line`, `-wash`, aliases of the neutral triplet): "Controls applied · outcome pending" in the inspector and "Applied · outcome pending" in the node footer, with an `Hourglass` icon. Once resolved, the control-time timeline row reads APPLIED (`Check`, same neutral treatment). The node has finished and its controls are live, but the attack step that decides its result hasn't happened yet. It borrows the neutral treatment because it makes no claim either way.
- **Waiting / scheduled:** `Hourglass`, tertiary ink, `border-strong` or `border-subtle` rule, no wash.

### Neutral
- **Sunken Carbon** (`surface-sunken`): inset wells for email bodies, JSON and evidence quotes.
- **Canvas Carbon** (`surface-canvas`): the React Flow ground under a 16px dot grid (`grid-dot`), which is also the snap grid.
- **Shell Carbon** (`surface-shell`): top bar, palette, inspector, timeline.
- **Cell Carbon** (`surface-raised`): nodes, inputs, secondary buttons.
- **Overlay Carbon** (`surface-overlay`): popovers, menus, tooltips, technique cells inside nodes.
- **Hover Carbon** (`surface-hover`): hover fill for rows, ghost buttons and menu items.
- **Rules** (`border-subtle`): region dividers and cell gutters. **Outlines** (`border-strong`): node and control boundaries, 3.25:1 or better on every surface they sit on.
- **Bone ink** in three steps: `text-primary`, `text-secondary` and `text-tertiary`. Tertiary is the dimmest text allowed and still clears 4.5:1 on the hover surface.

### Named Rules
**The Warm-Means-Outcome Rule.** Red, amber and green appear only as replay results (node footer and outline, attack strip, timeline, outcome banner). Never use them for decoration, phase, branding or generic warnings. The AI status pill uses `status-neutral` when degraded, not amber.

**The Triplet Rule.** Every phase and every status is drawn from exactly three values: ink (text, icon), line (rules, outlines, edges), wash (fills). Don't mix in opacity variants or ad-hoc tints.

**The Execution-Is-Not-Result Rule.** A result colour appears only once the case clock reaches the moment that decides it. Before that, a node is waiting, running or pending, never caught early. See *Execution states and the reveal rule*.

**The Bone-Is-Attention Rule.** The accent marks the one thing to look at: the primary action, the selection, focus or the moving token. Two bone elements fighting in one region means one of them is wrong. **Settled exception (owner-approved):** the Decision's taken branch stays bone after the token passes, as the record of the route; the travelling token still marks the live edge.

### Contrast (WCAG 2.2 AA, computed from the OKLCH tokens, sRGB-gamut-mapped)
Text needs 4.5:1. Meaningful lines and outlines need 3:1. Every pair passes.

| Foreground | Background | Ratio | Needs |
|---|---|---|---|
| text-primary | sunken / canvas / shell / raised / overlay / hover | 17.11 / 16.53 / 15.49 / 14.42 / 13.24 / 12.21 | 4.5 |
| text-secondary | sunken / canvas / shell / raised / overlay / hover | 10.59 / 10.23 / 9.59 / 8.93 / 8.20 / 7.56 | 4.5 |
| text-tertiary | sunken / canvas / shell / raised / overlay / hover | 6.87 / 6.64 / 6.22 / 5.79 / 5.31 / 4.90 | 4.5 |
| text-on-accent | accent | 14.32 | 4.5 |
| accent | shell / canvas | 14.17 / 15.12 | 4.5 |
| phase-da | da-wash / raised / shell | 6.64 / 7.89 / 8.48 | 4.5 |
| phase-cer | cer-wash / raised / shell | 6.34 / 7.34 / 7.88 | 4.5 |
| phase-pi | pi-wash / raised / shell | 8.24 / 9.87 / 10.60 | 4.5 |
| status-caught | caught-wash / raised / canvas / shell | 7.87 / 9.48 / 10.87 / 10.18 | 4.5 |
| status-missed | missed-wash / raised / canvas / shell | 5.41 / 6.25 / 7.16 / 6.71 | 4.5 |
| status-too-late | too-late-wash / raised / canvas / shell | 8.56 / 10.06 / 11.54 / 10.81 | 4.5 |
| status-neutral | neutral-wash / raised / canvas / shell | 6.80 / 7.78 / 8.92 / 8.36 | 4.5 |
| status-not-reached | raised / shell / canvas | 5.79 / 6.22 / 6.64 | 4.5 |
| phase lines da / cer / pi | canvas | 4.92 / 4.56 / 5.43 | 3 |
| status lines caught / missed / too-late / neutral / not-reached | canvas | 7.06 / 5.22 / 7.57 / 4.12 / 3.47 | 3 |
| border-strong | canvas / shell | 3.47 / 3.25 | 3 |
| edge-idle | canvas | 3.94 | 3 |
| edge-traversed (text-tertiary) / edge-active, edge-taken (accent) / edge-not-reached | canvas | 6.64 / 15.12 / 3.47 | 3 |
| pending (status-neutral) | pending-wash / raised / canvas | 6.80 / 7.78 / 8.92 | 4.5 |
| running (accent) | running-wash (accent-wash) | 10.39 | 4.5 |
| edge-label chip text: text-secondary / text-tertiary / accent | canvas | 10.23 / 6.64 / 15.12 | 4.5 |
| focus-ring (accent) | canvas / raised | 15.12 / 13.19 | 3 |

## Typography

**UI Font:** Archivo Variable, self-hosted with `@fontsource-variable/archivo` (the `wdth.css` build: weight 100–900, width 62–125%). Fallback: Segoe UI, system-ui.
**Data Font:** Red Hat Mono Variable, self-hosted with `@fontsource-variable/red-hat-mono`, using tabular figures and slashed zero. Fallback: Cascadia Mono, Consolas.

**Character:** Archivo is a grotesque from print headlines, and its width axis does the work a second family would otherwise do. It runs condensed for column headers, normal for reading, and wide only for the outcome word. Red Hat Mono is calm and narrow. Mono appears only where the content is data (case-clock times `T+072`, technique IDs `T1566.002`, node codes `DA-03`, durations, scores, domains), never as "techy" decoration.

### Hierarchy
- **Outcome** (720, 28/32px, width 112%, uppercase, +0.02em): BREACH / CONTAINED / STOPPED, and nowhere else.
- **Headline** (620, 20/26px): the outcome reason and dialog titles.
- **Title** (620, 16/22px): the playbook name and panel titles.
- **Node title** (620, 14/20px): node labels and inspector field values.
- **Body** (420, 13/18px): the UI default. Prose in the inspector and evidence runs 65–75ch at most.
- **Meta** (420, 12/16px): timeline rows, config summaries, helper text.
- **Band label** (620, 11/14px, width 84%, uppercase, +0.04em): phase bands, status footers, palette group headers, rail section headers.
- **Data** (mono 420, 11–14px, `tnum` + `zero`): times, IDs, codes, numbers.

### Named Rules
**The 11px Floor Rule.** Nothing renders below 11px, measured on screen (computed size × canvas zoom). Screen-share compression erases anything smaller. Demo states therefore run the canvas at zoom 1.0; node titles render at 14px. The canvas never zooms below 1.0 (ruling R21: at 0.85 the band labels fell to 9.35px), so an oversized graph is navigated by panning, never by shrinking.

**The Data-Wears-Mono Rule.** If it's a time, an ID, a code, a score or a URL, it's mono. If it's a word a person would say, it's Archivo.

## Layout

A fixed shell at 1440×900, separated by 1px `border-subtle` rules, never by gaps or cards:

| Region | Size | Token |
|---|---|---|
| Top bar | 48px high, one row at 1400px and wider; two 36px rows below 1400px (owner-approved 2026-11-01) | `--pf-topbar-h` |
| Attack-chain strip | 56px high, full width under the top bar | `--pf-strip-h` |
| Step palette | 232px expanded, 40px icon rail collapsed | `--pf-palette-w`, `--pf-palette-w-collapsed` |
| Inspector | 320px | `--pf-inspector-w` |
| Timeline | 216px expanded (about 8 rows of 23px), 32px collapsed | `--pf-timeline-h`, `--pf-timeline-row-h` |
| Canvas | the rest: 1080×584 at 1440 with the palette collapsed, 888×584 with it open | |

Below 1400px wide the top bar uses two 36px rows (owner-approved 2026-11-01); at 1400px and above it is one row.

The spacing scale is a 4px base (2, 4, 6, 8, 12, 16, 20, 24, 32, 40). Groups are tight (4–8px) and separate sections get 16–24px. v1 has no mobile layout. Widths from 1280 to 1600 keep the rails fixed and give the canvas the extra space; when width runs out, the canvas shrinks, never the node text.

### Canvas layout and viewport
- **Shipped playbook layout:** a wrapped left-to-right flow of three columns by three rows. Nodes are fixed cells, `216×124px` (`--pf-node-w`, `--pf-node-h`), so rows line up and footers align. Column gap `104px` (`--pf-node-gap-x`), row gutter `56px` (`--pf-node-gap-y`), and `64px` under the Decision row (`--pf-node-gap-y-branch`) for the branch routes and their chips. The grid is 856px wide. It fits at zoom 1 in the 1280 canvas (920px) and in the 1440 canvas with the palette open (888px).
  - Row 1: Report intake → Header analysis → URL analysis.
  - Row 2: AI triage → Human verdict → Decision. Decision sits at the end of the row, with the most open space around it.
  - Row 3: Containment → User notification → Lessons learned.
- **Viewport rule:** demo states run at **zoom 1.0** (`--pf-zoom-demo`), so 11px stays 11px. The initial viewport centres on the entry node, then follows the replay token. When the whole graph fits it is centred, and left-aligned with a 24px margin when the minimap sits beside it. The zoom floor is 1.0 (`--pf-zoom-min`, ruling R21) for every graph, so 11px is never shrunk. **Fit view** returns to this home view at zoom 1: it centres the graph when it fits and otherwise centres on the entry node, instead of shrinking. Navigate by panning: drag the pane, or scroll (the wheel pans, Shift+wheel pans sideways, `panOnScroll`); Ctrl+wheel, pinch and the zoom controls zoom between 1.0 and the 1.5 maximum. When the canvas is narrower than the graph (1280 with the palette open), drag, scroll or Fit view reaches every node.
- **Minimap** appears bottom-right only when the canvas is wide enough that it covers no node and no route (canvas ≥ graph + 12px detour + 24px margins + 136px). At 1440 with the palette collapsed it shows; at 1280, or with the palette open, it hides.
- The canvas snaps to a 16px grid, which is also the dot pattern.

## Elevation & Depth

Flat by default. Depth comes from tone: sunken → canvas → shell → raised → overlay → hover, each a step lighter on the same warm hue. Only things that float off the surface get shadows.

### Shadow Vocabulary
- **Overlay** (`box-shadow: 0 12px 32px -8px oklch(0 0 0 / 0.6), 0 2px 6px -2px oklch(0 0 0 / 0.45)`): popovers, menus, dialogs, toasts.
- **Drag** (`box-shadow: 0 10px 22px -8px oklch(0 0 0 / 0.65)`): a node while it is being dragged.

### Named Rules
**The No-Glow Rule.** No zero-offset coloured halos, no neon edges, no gradients. A missed node is red because of its outline, footer and icon, not because it glows.

## Shapes

Square-cut, like matrix cells. Technique cells, chips and handles use `cell` (2px). Buttons, inputs, selects and nodes use `control`/`node` (4px). Popovers and dialogs use `panel` (6px). React Flow handles are 8px squares (canvas fill, `border-strong` 1.5px), not dots. Edges are orthogonal with 8px rounded corners, so they bend at right angles like a routed diagram. Pills and full rounding are reserved for the 6px status dot in the AI provenance pill.

## Components

### Top bar (one row, reserved widths)
A three-column grid, `minmax(0,1fr) auto minmax(0,1fr)`, so the centre group stays centred and the sides give way first.
- **Left:** identity (`PhishFlow`, condensed bold) · `Case · Podesta 2016` over the playbook name (13px semibold; truncates with an ellipsis and a tooltip carrying the full name) · scenario selector (`--pf-scenario-w` 136px).
- **Centre:** Replay / Pause / Resume (primary, fixed `--pf-replay-btn-w` 84px so the label swap never shifts the row) · Step (secondary) · Reset (ghost) · speed (56px) · case clock (mono 16px bone, fixed `--pf-clock-w` 72px, fits `T+999`) · state chip (fixed `--pf-state-chip-w` 88px: **Ready / Running / Paused / Complete**; Running uses the running colour, the others bone ink on `border-strong`).
- **Right, quieter:** AI provenance pill (status dot + the bridge state: `Claude Code connected`, `Bridge offline · cached` or `Live AI degraded · cached`, max `--pf-ai-pill-max-w` 208px, truncates with a tooltip that names the source and says the AI is advisory) · Compare (ghost) · **File** menu (ghost, with a chevron) holding Save, Load and Export SOP.
- Nothing overlaps at 1280, 1440 or 1600 wide; this is checked with Playwright bounding boxes. If one row can't hold it at a narrower width, fall back to two compact rows and shrink the canvas instead of the node text.

### Buttons (shadcn `Button`, themed through variables)
- **Shape:** 4px corners, 28px high (`size="sm"`) in the top bar.
- **Primary:** bone signal fill, carbon text. Use it once per region: Replay/Pause.
- **Secondary:** cell carbon fill, bone text (Step). **Ghost:** transparent, with `surface-hover` on hover (Reset, Compare, File). **Outline:** `border-strong`.
- **Focus:** a 2px bone ring with 2px offset, on every interactive element.

### Step palette
232px expanded: a `Steps` header with a collapse toggle (`PanelLeftClose`), then the node kinds grouped under phase-band headers, each a 32px row (icon, title, mono default duration). Collapsed to a 40px icon rail: an expand toggle (`PanelLeftOpen`), then each phase's code (`DA`, `CER`, `PI`, mono in phase ink above a phase-line rule) over icon buttons with tooltips. **Collapsed is the default during replay.**

### Playbook node (signature component)
A fixed `216×124px` cell, top to bottom:
- **Band (22px):** phase wash fill, phase-ink band label (short phase name), mono node code on the right (`DA-03`), phase-line bottom rule.
- **Title row:** kind icon (lucide, 15px, 1.75 stroke) + node title (**14px semibold, the strongest element**), mono effective duration on the right (`25m`).
- **Marker row (two kinds only):**
  - Human verdict: a **Human gate** marker (`UserRoundCheck` + band-label word, `border-strong` outline, never a result colour), then the verdict once revealed (`→ Malicious`).
  - AI triage: an **Advisory** marker (`Info` + band-label word), then the mono score once revealed (`phishing 0.98`).
- **Summary line (12px, `text-secondary`):** one line, written to fit (≤ 34 characters), that says what the node checks or, once revealed, what it found or decided ("SPF + DMARC fail · name spoof", "Routed: malicious → Containment"). Never cut off the meaning with an ellipsis; the full text goes in the inspector. The AI node's summary names the actual provider ("Cached · claude-opus-5-5", "Heuristic", "Claude Code · <model>"). The human verdict's summary is its mode: "Forced choice · 2 approvers" or "Free text · 1 approver".
- **Technique cells:** mono IDs, secondary to everything above.
- **Footer (24px):** status wash, status icon (13px) + band-label word + mono case time on the right, status-line top rule. The case time is when the result became known, which for a control node is the deciding attack step, not the control time. The outline also takes the status line colour.
- **Human verdict title:** the node is titled **"Human verdict"** in every shipped playbook. Its mode lives on the summary line, and the Human gate marker always shows.
- **Not reached:** dashed outline and footer rule, no washes, tertiary ink. "Dim" comes from form, not opacity, so its text still passes contrast.
- **Selected:** a 2px canvas gap, then a 2px bone ring.
- **Resolve motion:** when a node gets its status, the line colour arrives first and the wash fades in over `600ms` (`ease-out`). Reduced motion swaps instantly.

### Execution states and the reveal rule
Execution state is not a result. The footer, inspector and timeline show one of:

| State | When | Footer |
|---|---|---|
| Waiting | the clock hasn't reached the node | `Hourglass` + WAITING, tertiary ink, `border-subtle` rule |
| Running | the clock is inside the node's duration | `Timer` + RUNNING + `until T+107`, running wash, running line |
| Controls applied · outcome pending | the node finished and its controls are live, but the attack step that decides its result is still ahead | `Hourglass` + "Applied · outcome pending" (the short form fits the 216px footer; the inspector chip spells out "Controls applied · outcome pending"), `pending` triplet (neutral treatment) |
| Result | the clock has reached the deciding moment | the status triplet, icon, word and case time |

- **Reveal rule:** nothing ahead of the case clock shows a result. Steps ahead of the clock look waiting (canvas) or scheduled (strip).
- **Deciding moment:** a node without controls is decided when it finishes. A node whose controls blocked an attack step is decided when that step is attempted (Containment: done T+102, decided at the login attempt T+120). A node that was too late is decided when it finishes, because the step it needed to beat is already in the past. Any other node with controls waits until the attack side settles.
- **Never backdate a success** to the time the controls were applied. The engine's final statuses are unchanged; the UI gates them by the clock.

### Replay edges
Orthogonal routes with 8px corners. Every edge ends in an 8px arrowhead (`--pf-edge-arrow`) filled with the edge's own line colour. State is carried by line form, not hue alone:

| Edge | Line | Contrast on canvas |
|---|---|---|
| Idle (not yet travelled) | solid `edge-idle` 1.5px | 3.94:1 |
| Traversed | solid `edge-traversed` (= `text-tertiary`) 1.5px | 6.64:1 |
| Active (the token's edge) | solid bone 2px, with the token: an 8px bone square with a canvas outline, `700ms` per edge at 1× | 15.12:1 |
| Taken branch (Decision) | solid bone 2px (`edge-taken`); it stays bone after the token passes, because it records the route (settled, owner-approved exception to Bone-Is-Attention) | 15.12:1 |
| Not taken / not reached | dashed `4 4`, `edge-not-reached` 1.5px | 3.47:1 |

- **Routing:** edges along a row run straight between side handles level with the title row (38px from the top). Row-to-row wraps leave the bottom centre, run along the row gutter, and enter the next row's first node from the top.
- **Decision routing has clearance.** Each branch has its own visible 8px source port in the branch's line colour: **Malicious** at the bottom left, **Benign** at the bottom right (straight down into Lessons learned), **Suspicious** on the right side. The taken branch is bone. Branches not taken are quiet dashed lines routed *outside* the main row gutter: Suspicious steps 12px (`--pf-edge-detour`) outside the grid, runs under the bottom row and enters Containment from below, so it never crosses another edge.
- **Edge label chips** (18px, `--pf-edge-label-h`, canvas fill, 11px): branch chips **Malicious / Suspicious / Benign** carry the edge's line colour as their border (dashed when not taken; bone text when taken). The AI triage → Human verdict edge carries an **Advisory input** chip (`Info` icon, `text-secondary`), so it reads as input to the human gate. Chips sit in gutters or column gaps and **never overlap a node**; this is checked with Playwright bounding boxes.

### Attack-chain strip (signature move)
A full-width row of cells under the top bar: a label cell (`--pf-strip-label-w` 112px: ATTACK CHAIN · scenario), one cell per case attack step in order, then the next-attack box or the outcome banner.
- **Step cell:** line one is the status icon + mono technique ID + mono case time; line two is the step label, which **describes what happened**. Its fill is the step's outcome wash, with a 2px inset bottom rule in the outcome line colour.
  - Happened: `missed` (or `neutral` for delivery), present-tense step label ("User clicks link").
  - Prevented: `caught`, with a past-tense blocked/prevented label derived per step ("Login blocked", "Click prevented", "Entry blocked", "Collection blocked"). A green "Attacker logs in" is wrong.
  - Never ran: `not-reached`, label **"Not reached"** at every width (the full step name is the tooltip), and no time.
  - Still ahead of the clock: **scheduled**, `Hourglass`, tertiary ink, `border-strong` rule, its scheduled time and present-tense label.
- **Next-attack box** (`--pf-strip-next-w` 268px), during replay: a NEXT ATTACK band label, then the event name, its scheduled time and the countdown (`Attacker logs in · T+120 · in 15 min`). **Nothing else**; the list of controls belongs in the inspector.
- **Outcome banner** (`--pf-strip-outcome-w` 448px), at completion: the box widens into the banner. **Settled (owner-approved):** the outcome banner *is* the widened last cell of the strip; there is no canvas overlay, so it never covers a node. It shows the status icon (24px), the outcome word in the outcome type (STOPPED in `caught` ink, CONTAINED in `too-late` ink with `ShieldAlert`, BREACH in `missed` ink), and the reason in two lines naming the deciding step and control with their times. For improved + assume-breach: "Login attempt blocked T+120" / "Credentials reset + MFA enforced T+102". CONTAINED names the access first: "Attacker logged in T+120" / "Mailbox collection blocked T+140". The engine's `outcome.reason` is the tooltip. All values come from `simulate()`.

### Inspector (follows the selected node's job)
A phase band with the **full** phase name and node code, then the kind icon, node title (16px) and the node kind's description. Sections are 11px band-label headings over 12–13px content. The order depends on the node's job:
- **Containment / User notification:**
  1. **Execution:** the state chip, the start → done times, the control switches, and "Live since T+102: …".
  2. **Next relevant attack:** the countdown, "Login attempt in 15 min · T+120", then "Controls applied: Credentials reset, MFA enforced" (this node's controls that race the step). The wording switches to "Prevented by …" only once the clock has passed the step and the engine recorded it as prevented. Once the chain has stopped: "None. The attack chain stopped at T+120."
  3. **Timing and outcome:** one **"Control lead time: 18 min"** line per raced step still ahead of the controls, then the outcome explanation ("The outcome is decided at T+120, when the login attempt is made. It is not credited before then.", or the caught or too-late sentence once revealed).
  4. **Earlier attack steps** (quiet): raced steps that happened before the controls, with how long before.
  5. **Evidence supporting the human verdict:** collapsible, collapsed by default, with the item count and combined strength.
- **Analysis nodes** (report intake, header, URL, AI triage): **Evidence first** (full text, weight, provenance), then Checks (the config switches), then Result and timing. The URL-analysis summary wording "Redirect · lookalike .tk · harvest" is owner-approved.
- **Human verdict:** **Approval requirements** (input mode, approvers, the time a second approval adds, the human-gate note) → **Verdict** (state chip, verdict, engine note) → **Why too late**, when it applies → evidence considered (collapsible).
- **Provenance** closes every variant. **Sourced** (phase-DA ink, outlined) and **Reconstructed** (tertiary, outlined) are full words at 11px on every evidence row and in the legend, never abbreviated.
- The inspector body scrolls on its own (`overflow-y: auto` under a fixed header); the page and canvas never scroll with it, and an expanded evidence list stays reachable to its last row and the provenance legend.

#### Lead time and countdown are separate figures
- **Control lead time** = attack step time − control completion time. Label: "Control lead time: 18 min". It is a fixed property of the run.
- **Countdown** = attack step time − current case clock. Label: "Login attempt in 15 min · T+120". It changes as the clock moves.
- Both are computed from the replay state and never hardcoded. "Min to spare" is not used, because next to a live clock it reads as a countdown.

#### "Too late" names its deadline
The inspector states which attack step was missed and by how much, naming what actually reached the user. The analyst's verdict is not a warning: `userWarned` comes only from a reply that reaches the user. That reply is the User notification step (its reporter notice or org-wide warning), or the human verdict itself only when the report was forwarded to IT, who answer the reporter directly (the 2016 reply). So in improved + assume breach the human verdict (report button, T+87) is a correct verdict and shows **Caught**. The late warning belongs to User notification, which reads: "Too late to prevent User clicks link (T+10). User warned went live at T+107, 97 min after it." A human verdict shows **Why too late** only when it delivered the reply itself: "Too late to prevent User clicks link (T+10). Verdict completed and reached the user at T+n, … after the link click (T+10)." It also states what can still be stopped ("Credentials entered already at T+12; login attempt at T+120 can still be stopped."). All times, gaps and steps come from `simulate()` (its `preventedBy` lists, step times and delivered replies). The result itself is never adjusted. The timeline row of a too-late node carries the same deadline: "User notification: User notified · too late for link click (T+10)".

### Timeline rows
23px rows in a fixed grid: mono time `T+045` · lane (Attack with a `Crosshair` icon, or "Defence DA/CER/PI" with an 8px phase square) · event text (one line, kept short: analysis rows give the finding count and the node summary, and the full text is in the inspector) · mono technique ID or node code · status icon + word. Rows are separated by hairline rules, with `surface-hover` on hover. Rows of the selected node use `accent-wash`.
- Attack and defence rows share one case clock. At equal times, defence rows come before attack rows (engine order), and result rows come after the attack row that decided them.
- **Control time and result time are separate rows.** At the control time the row reads "Containment: controls applied · …" with `Hourglass` + PENDING while the outcome is open, and `Check` + **APPLIED** (neutral treatment) once it is resolved. A separate row at the deciding attack time carries the result ("Containment result: Login attempt prevented · control lead time 18 min", CAUGHT). The control row never shows the result colour.
- During replay the last row is the live **Now** row (running colour: "User notification running until T+107"). The list auto-scrolls to the latest event, and the header says "Following latest" (or "Paused").
- Clicking a row selects its node and highlights it on the canvas.

### React Flow chrome
Minimap on shell carbon, with node rectangles in their state line colour (so the minimap reads like a coverage matrix) and a sunken-carbon mask; shown only where it covers nothing (see the viewport rule). Controls are shell-carbon buttons with subtle rules and secondary ink, bottom-left. The attribution stays, at 11px in tertiary ink.

### Inputs / Fields
Cell carbon fill, `border-strong` outline, 4px corners, 28px high, a bone caret, and a bone 2px focus ring. Invalid fields use the `missed` line plus an inline message that names the problem.

## Do's and Don'ts

### Do:
- **Do** read every colour from a `--pf-*` token, or from its Tailwind alias (`bg-raised`, `text-phase-da`, `border-caught-line`, `bg-pending-wash`).
- **Do** pair every status colour with its lucide icon and its word: CAUGHT, NEUTRAL, MISSED, TOO LATE, NOT REACHED.
- **Do** put the phase on top of a node and the result on the bottom.
- **Do** set times as `T+072` in Red Hat Mono with tabular figures.
- **Do** keep text at 11px or larger, and keep demo states at canvas zoom 1.
- **Do** gate every result by the case clock and show "Controls applied · outcome pending" until the deciding attack step.
- **Do** compute every time, lead time and countdown from the replay result.
- **Do** use `prefers-reduced-motion`: the duration tokens drop to 0ms and the token steps node to node.

### Don't:
- **Don't** use purple gradients, glassmorphism, neon glows, or "Inter on slate" defaults (spec §2 anti-goal).
- **Don't** use red, amber or green for anything except replay results.
- **Don't** dim a node with opacity. Use the not-reached form (dashed line, no wash, tertiary ink).
- **Don't** use mono for labels, headings or buttons.
- **Don't** backdate a result to the control time, or write "min to spare" next to a live clock.
- **Don't** let an edge label, minimap or overlay sit on top of a node.
- **Don't** add cards inside panels, coloured side-stripes on list items, kickers above headings, or decorative section numbers.
- **Don't** load fonts or icons from a CDN. Everything is self-hosted and must render offline.
