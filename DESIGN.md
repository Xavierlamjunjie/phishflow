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
---

# Design System: PhishFlow

> Locked once the owner approves it at the Task 9 review. Changes after that need the owner's explicit approval. Tokens live in `src/styles/tokens.css` (the `--pf-*` custom properties) and are mapped to shadcn, Tailwind `@theme` and React Flow in `src/index.css`. The frontmatter above is normative. If code and this file disagree, the code is wrong.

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

Outcome banners alias these: BREACH uses `missed`, STOPPED uses `caught`.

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

**The Bone-Is-Attention Rule.** The accent marks the one thing to look at: the primary action, the selection, focus or the moving token. Two bone elements fighting in one region means one of them is wrong.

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
| focus-ring (accent) | canvas / raised | 15.12 / 13.19 | 3 |

## Typography

**UI Font:** Archivo Variable, self-hosted with `@fontsource-variable/archivo` (the `wdth.css` build: weight 100–900, width 62–125%). Fallback: Segoe UI, system-ui.
**Data Font:** Red Hat Mono Variable, self-hosted with `@fontsource-variable/red-hat-mono`, using tabular figures and slashed zero. Fallback: Cascadia Mono, Consolas.

**Character:** Archivo is a grotesque from print headlines, and its width axis does the work a second family would otherwise do. It runs condensed for column headers, normal for reading, and wide only for the outcome word. Red Hat Mono is calm and narrow. Mono appears only where the content is data (case-clock times `T+072`, technique IDs `T1566.002`, node codes `DA-03`, durations, scores, domains), never as "techy" decoration.

### Hierarchy
- **Outcome** (720, 28/32px, width 112%, uppercase, +0.02em): BREACH / STOPPED, and nowhere else.
- **Headline** (620, 20/26px): the outcome reason and dialog titles.
- **Title** (620, 16/22px): the playbook name and panel titles.
- **Node title** (620, 14/20px): node labels and inspector field values.
- **Body** (420, 13/18px): the UI default. Prose in the inspector and evidence runs 65–75ch at most.
- **Meta** (420, 12/16px): timeline rows, config summaries, helper text.
- **Band label** (620, 11/14px, width 84%, uppercase, +0.04em): phase bands, status footers, palette group headers, rail section headers.
- **Data** (mono 420, 11–14px, `tnum` + `zero`): times, IDs, codes, numbers.

### Named Rules
**The 11px Floor Rule.** Nothing renders below 11px at 100% zoom. Screen-share compression erases anything smaller. The canvas never fits-to-view below 0.85 zoom in a demo state.

**The Data-Wears-Mono Rule.** If it's a time, an ID, a code, a score or a URL, it's mono. If it's a word a person would say, it's Archivo.

## Layout

A fixed four-region shell at 1440×900: top bar `48px`, left palette `232px`, right inspector `320px`, bottom timeline `176px` (collapsing to `32px`). The canvas takes the rest and is the dominant surface. The attack-chain strip (`52px`) sits at the top of the canvas column. Regions are separated by 1px `border-subtle` rules, never by gaps or cards. The spacing scale is a 4px base (2, 4, 6, 8, 12, 16, 20, 24, 32, 40). Groups are tight (4–8px) and separate sections get 16–24px. The canvas snaps to a 16px grid, which is also the dot pattern. Nodes are `216px` wide. v1 has no mobile layout; widths from 1280 to 1600 keep the rails fixed and give the canvas the extra space.

## Elevation & Depth

Flat by default. Depth comes from tone: sunken → canvas → shell → raised → overlay → hover, each a step lighter on the same warm hue. Only things that float off the surface get shadows.

### Shadow Vocabulary
- **Overlay** (`box-shadow: 0 12px 32px -8px oklch(0 0 0 / 0.6), 0 2px 6px -2px oklch(0 0 0 / 0.45)`): popovers, menus, dialogs, toasts.
- **Drag** (`box-shadow: 0 10px 22px -8px oklch(0 0 0 / 0.65)`): a node while it is being dragged.

### Named Rules
**The No-Glow Rule.** No zero-offset coloured halos, no neon edges, no gradients. A missed node is red because of its outline, footer and icon, not because it glows.

## Shapes

Square-cut, like matrix cells. Technique cells, chips and handles use `cell` (2px). Buttons, inputs, selects and nodes use `control`/`node` (4px). Popovers and dialogs use `panel` (6px). React Flow handles are 8px squares (canvas fill, `border-strong` 1.5px), not dots. Edges are smoothstep with an 8px corner, so they bend at right angles like a routed diagram. Pills and full rounding are reserved for the 6px status dot in the AI provider pill.

## Components

### Buttons (shadcn `Button`, themed through variables)
- **Shape:** 4px corners, 28px high (`size="sm"`) in the top bar.
- **Primary:** bone signal fill, carbon text. Use it once per region: Replay.
- **Secondary:** cell carbon fill, bone text (Step). **Ghost:** transparent, with `surface-hover` on hover (Reset). **Outline:** `border-strong` (Export SOP, Save, Load).
- **Focus:** a 2px bone ring with 2px offset, on every interactive element.

### Playbook node (signature component)
- **Band (22px):** phase wash fill, phase-ink band label (short phase name), mono node code on the right (`DA-03`), phase-line bottom rule.
- **Body:** kind icon (lucide, 15px, 1.75 stroke) + node title, mono duration (`15m`) on the right; one meta line of config summary; technique IDs as `technique-cell`s.
- **Footer (24px):** status wash, status icon (13px) + band-label word + mono case time on the right, status-line top rule. The outline also takes the status line colour.
- **Not reached:** dashed outline and footer rule, no washes, tertiary ink. "Dim" comes from form, not opacity, so its text still passes contrast.
- **Selected:** a 2px canvas gap, then a 2px bone ring.
- **Resolve motion:** when a node gets its status, the line colour arrives first and the wash fades in over `600ms` (`ease-out`). Reduced motion swaps instantly.

### Replay edges
State is carried by line form, not hue alone: **idle** solid `edge-idle` 1.5px, **traversed** solid `text-tertiary` 1.5px, **active** solid bone 2px with the token (an 8px bone square with a canvas outline) travelling it over `700ms` per edge at 1×, **not reached** dashed `4 4` in `status-not-reached-line`. Decision branch labels use the edge-label variables on a canvas-coloured chip.

### Attack-chain strip (signature move)
A row of cells, one per case attack step, in order. Each cell shows the status icon + mono technique ID + mono case time on line one, and the step label on line two. Its fill is the step's outcome wash, with a 2px inset bottom rule in the outcome line colour. A step that happened is `missed` (or `neutral` for delivery), one that was prevented is `caught`, and one that never ran is `not-reached`. The strip ends in the outcome cell (STOPPED / BREACH, in the outcome type) with the deciding step.

### Timeline rows
23px rows in a fixed grid: mono time `T+045` · lane (Attack with a `Crosshair` icon, or the phase code with a 8px phase square) · event text · mono technique ID · status icon + word. Rows are separated by hairline rules, with `surface-hover` on hover.

### React Flow chrome
Minimap on shell carbon, with node rectangles in their status line colour (so the minimap reads like a coverage matrix) and a sunken-carbon mask. Controls are shell-carbon buttons with subtle rules and secondary ink.

### Inputs / Fields
Cell carbon fill, `border-strong` outline, 4px corners, 28px high, a bone caret, and a bone 2px focus ring. Invalid fields use the `missed` line plus an inline message that names the problem.

## Do's and Don'ts

### Do:
- **Do** read every colour from a `--pf-*` token, or from its Tailwind alias (`bg-raised`, `text-phase-da`, `border-caught-line`).
- **Do** pair every status colour with its lucide icon and its word: CAUGHT, NEUTRAL, MISSED, TOO LATE, NOT REACHED.
- **Do** put the phase on top of a node and the result on the bottom.
- **Do** set times as `T+072` in Red Hat Mono with tabular figures.
- **Do** keep text at 11px or larger, and keep demo states at canvas zoom 0.85 or higher.
- **Do** use `prefers-reduced-motion`: the duration tokens drop to 0ms and the token steps node to node.

### Don't:
- **Don't** use purple gradients, glassmorphism, neon glows, or "Inter on slate" defaults (spec §2 anti-goal).
- **Don't** use red, amber or green for anything except replay results.
- **Don't** dim a node with opacity. Use the not-reached form (dashed line, no wash, tertiary ink).
- **Don't** use mono for labels, headings or buttons.
- **Don't** add cards inside panels, coloured side-stripes on list items, kickers above headings, or decorative section numbers.
- **Don't** load fonts or icons from a CDN. Everything is self-hosted and must render offline.

## Pending Refinements (owner review round 2, 2026-10-25, NOT YET APPLIED)

These come from the owner's review of `screenshots/layout.png` (the static `?layout` preview of the finished dashboard). They are binding for the remaining Task 9 pass and for Tasks 10–12. Apply them, then delete this heading and fold each rule into its section above.

1. **Top bar is a single row with reserved widths.** The current preview overlaps clock, AI text, state chip and scenario selector.
   - Left: identity · case · playbook (truncates with a tooltip) · scenario selector.
   - Centre: Replay/Pause · Step · Reset · speed · case clock (fixed width, fits `T+999`) · state chip (fixed width; Ready / Running / Paused / Complete).
   - Right: AI provenance pill (max width, truncates with a tooltip) · Compare · a **File** menu holding Save, Load and Export SOP.
   - Nothing may overlap at 1280, 1440 or 1600px wide. If one row can't hold it at 1280, fall back to two compact rows, and shrink the canvas instead of the node text.
2. **Execution state ≠ result state.** A node's result (caught / missed / too-late) is shown only once the case clock reaches the attack step that decides it. Before that, a node whose controls are live shows **"Controls applied · outcome pending"** (neutral treatment plus an hourglass icon). This applies to the node footer, the inspector and the timeline. The timeline row at the control time reads "Controls applied", and a separate row at the deciding attack time records the result. Never backdate a success to the time the controls were applied. The engine's final statuses are unchanged; the UI gates them by the clock.
3. **"Too late" names its deadline.** The inspector states which attack step was missed: "Too late to prevent User clicks link (T+10)". It also states when later steps are still preventable: "Credentials already entered at T+12; login at T+120 can still be stopped". Take both from the engine's preventedBy and step times. Never adjust the result.
4. **Lead time and countdown are separate figures.**
   - Lead time = attack step time − control completion time. Label: "Control lead time: 18 min".
   - Countdown = attack step time − current case clock. Label: "Login attempt in 15 min · T+120".
   - Both are computed from the replay state and never hardcoded.
   - The next-attack box (top right of the strip) shows the event name, scheduled time and countdown, and nothing else. The full list of controls stays in the inspector.
5. **Decision routing has clearance.**
   - Give the Decision node more space on every side.
   - Each branch gets its own source handle and a readable label chip.
   - The branch taken is bone. Branches not taken are quiet dashed lines routed outside the main row gutter, so they don't cross other edges.
   - Edge labels such as "Advisory input" must never overlap a node.
6. **The inspector follows the selected node's job.**
   - Containment / Notification: execution state + applied controls → the next relevant attack (countdown) → timing and outcome explanation (lead time) → past attack steps in a secondary section → a collapsible "Evidence supporting the human verdict".
   - Analysis nodes: evidence first.
   - Human verdict: approval requirements → verdict → too-late explanation if any.
   - Source and reconstruction labels stay visible and readable.
7. **The human verdict title is "Human verdict".** "Forced choice · 2 approvers", or "Free text · 1 approver", goes on the secondary summary line. The Human gate marker stays. Rename the node label in `src/playbooks/*.json` and update any test that matches the old label.

Verification for this round: screenshots at 1280, 1440 and 1600 wide (900 tall), with palette open and collapsed, in the Running, Paused and Complete states, plus a long playbook name. Measure rendered text with Playwright (≥ 11px everywhere, node titles ≥ 14px).
