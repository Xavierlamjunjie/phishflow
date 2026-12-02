# PhishFlow — Design

Date: 2026-10-25
Status: Approved by owner; v1 implemented 2026-11-01
Working name: **PhishFlow** (owner may rename)

---

## 1. Intent and why

The owner is a second-year student aiming for a **blue team internship**. PhishFlow is a portfolio project to show interviewers two things:

1. They think like a SOC analyst about phishing response: workflow, triage, verdicts, containment, lessons learned, mapped to **NIST SP 800-61** and **MITRE ATT&CK**.
2. They are serious about **AI in security**, used responsibly: AI as an analyst helper behind a human gate, and AI as an adversary that stress-tests defences.

The project is **local only**. It never goes on GitHub or any host. The owner shows it in interviews by **screenshots and live screen-share**. Anything that would only matter for public hosting (SEO, deploy pipelines, multi-user auth) is out of scope.

### The demo the whole project serves (about 3 minutes)

- **Beat 1: replay the real breach (~40s).** Load the Podesta 2016 case and replay it through the *actual 2016 workflow*. A token walks the canvas. The free-text "legitimate" verdict node flashes red, the credential is entered, and the mailbox is lost.
- **Beat 2: fix it (~40s).** Switch to the owner's improved playbook and replay the same case. Every node goes green and the breach is stopped. Each node shows its NIST phase and ATT&CK technique.
- **Beat 3: the AI adversary (~90s), the memorable moment.** Click "Red-team this playbook." Claude reads the playbook and writes a *new* phishing variant built to slip past it. Replay shows a node going red. The owner drags in a new node, replays, and it's green again. Coverage score goes up.

**v1 delivers Beats 1 and 2.** Beat 3 is the first roadmap item, built later by a smaller model under the owner's review (see §9).

---

## 2. Goals, non-goals, anti-goals

### Goals
- An interactive, polished **node-graph playbook builder** that looks credible next to real SOAR tools (Tines, Splunk SOAR, Cortex XSOAR).
- A deterministic **case replay** that animates a case through a playbook and shows where it's caught or missed.
- A **Podesta 2016** case with two playbooks shipped: "2016 actual workflow" (fails) and "Improved credential-phish playbook" (succeeds).
- An **AI triage node** backed by the owner's Claude Pro plan (via Claude Code headless mode), with an **offline heuristic fallback** so the demo never dies.
- **Save/load** playbooks as local JSON files. **Export** a playbook as a Markdown SOP.
- A **ROADMAP.md** and project rules that let a smaller model add improvements one reviewable item at a time.

### Non-goals
- Not a production SOAR. No real mailbox ingestion, no real ticketing, no real containment actions (no API calls to Google/M365/etc.). Containment nodes are simulated.
- No hosting, no GitHub, no CI, no multi-user, no login.
- No mobile layout. Target is a laptop screen (1440×900 and up) for screen-share.
- No Anthropic API key and no API billing.

### Anti-goals (failure even if it "works")
- **Looks AI-generated or templated.** Purple gradients, generic cards, Inter-on-slate defaults. Screenshots are the product, so this kills it.
- **The live demo can fail.** Beats 1–2 must work with the Claude bridge down, with no network, and with Pro usage limits hit.
- **AI makes final decisions.** The AI triage node never closes or contains a case by itself. A human verdict node always follows it.
- **Prompt injection through email content.** Email bodies are attacker-controlled. They must never be able to make Claude run tools, read files, or act outside "return a verdict."
- **Red-team variants that work as real attacks.** Generated variants are text-only simulation artifacts with fictional domains, clearly labelled. (Applies to Beat 3, but the data model should be ready for it.)
- **Account risk.** Never extract or reuse the Claude Code OAuth token to call the API directly. That breaches subscription terms. Only the supported `claude -p` headless path is allowed.

---

## 3. Constraints

- **OS:** Windows 11. Paths contain spaces (`D:\X School\Y2T1\AI proj`). All scripts must handle that.
- **Runtime:** Node 22.16, npm 10.9. Python 3.10 is present but **not** required by the app.
- **Claude Code:** v2.1.310 installed and logged in with the owner's Pro plan. Calls count against Pro usage limits.
- **Git:** local repo initialised. Never add a remote. Never push.
- **Design tooling the builder must use:** Anthropic `frontend-design` skill, **Impeccable** (source: `pbakaus/impeccable`, Apache 2.0; the owner installs it via `/plugin marketplace add pbakaus/impeccable` then `/plugin`; confirm it loads before UI work starts) (writes and enforces `PRODUCT.md` + `DESIGN.md`; run `/impeccable audit` on UI work), Playwright MCP for the screenshot-critique loop, context7 for current React Flow and shadcn docs. Do **not** use `taste-skill` or `hallmark` here; they target landing pages and conflict with Impeccable.
- **Owner's experience:** student. Code should be readable and conventional, since the owner will walk interviewers through it.

---

## 4. Decided by the owner

| Decision | Owner's choice |
|---|---|
| Problem domain | Phishing response workflows |
| Case to model | A famous real incident; Podesta 2016 accepted |
| Main screen | **Layout A: free-form canvas graph** with palette, canvas, inspector (chosen over vertical pipeline and 3-pane console) |
| Stack | **Vite + React + React Flow** with an `npm run dev` step |
| AI provider | **Claude Code headless (`claude -p`) through a local bridge**, using the Pro plan. No API key. |
| Fallbacks | Offline heuristic scorer now; **Ollama** local model later (roadmap) |
| Hosting | Local machine only; shown via screenshots and screen-share |
| Design skill | **Impeccable** plus frontend-design, Playwright, context7 |
| Signature moment | The three-beat demo above, with Beat 3 as the differentiator |
| v1 vs roadmap | v1 = Beats 1–2. Beat 3 = first roadmap item. |
| Roadmap workflow | Owner **reviews every item as it lands**. Smaller model does one item, stops, reports. |
| Replay model | **Race**: attack advances on a case clock while the playbook runs; late defences lose |
| Case sourcing | News and security research only, **no leaked emails**; gaps filled with values tagged "reconstructed for simulation" |
| Verdict logic | Evidence-driven, never scripted per playbook (follows from choosing Beat 3) |

---

## 5. Product description

### 5.1 Main screen (Layout A)

- **Top bar:** app name, current playbook name (editable), case selector, **Replay ▶ / Step / Reset** controls, AI provider status pill (`Claude Code ● connected` / `Heuristic (offline)`), Save, Load, Export SOP.
- **Left: step palette.** Node types grouped by NIST 800-61 phase. Drag onto canvas.
- **Centre: canvas.** React Flow: pan, zoom, minimap, snap grid, curved edges, multi-select, delete, undo/redo. Decision nodes have labelled output handles (e.g. Malicious / Suspicious / Benign).
- **Right: inspector.** Edit the selected node: label, config fields specific to its type, NIST phase (read-only, from type), ATT&CK technique tags. During replay it shows that node's evaluation result and evidence.
- **Bottom (collapsible): replay log / incident timeline.** Ordered events from the replay, each with timestamp-in-case, node, result, and ATT&CK tag. (*My call*, borrowed from mockup C's timeline; collapsible so the canvas stays dominant.)

### 5.2 Node types (v1)

Each node type has: a NIST 800-61 phase (drives colour), default ATT&CK tags, a config schema shown in the inspector, and an **evaluator** used by replay.

| Node | NIST phase | Example config | What its evaluator checks against the case |
|---|---|---|---|
| Report intake | Detection & Analysis | channel (report button / forward to phish@ / none) | Was the email reported, and how fast |
| Header analysis | Detection & Analysis | check SPF, DKIM, DMARC, display-name vs address, reply-to mismatch | Case header signals |
| URL / attachment analysis | Detection & Analysis | expand shorteners, lookalike-domain check, sandbox detonation (simulated) | Case link/attachment signals |
| AI triage | Detection & Analysis | provider (auto / Claude Code / heuristic), threshold | Calls provider (see §6); returns score, label, reasons, ATT&CK tags |
| Human verdict | Detection & Analysis | **verdict input: free text vs forced choice**; require 2-person approval | Models the 2016 failure: free text + single approver can produce a wrong action |
| Decision | (inherits) | branch on verdict | Routes token to Malicious / Suspicious / Benign edge |
| Containment | Containment, Eradication & Recovery | reset credentials, revoke sessions, enforce MFA, block sender/domain, purge from mailboxes (all simulated) | Whether the actions would stop the case's attack (e.g. MFA stops stolen-password login) |
| User notification | Containment, Eradication & Recovery | notify reporter / org-wide warning | Communication step happened |
| Lessons learned | Post-Incident Activity | notes, follow-up actions | Always passes; feeds SOP export |

The builder may add small helper nodes (e.g. Start/End) if React Flow needs them.

**Evaluators are evidence-driven, never scripted per playbook.** (Follows from the owner choosing Beat 3: an edited or user-built playbook must give honest results.) Each evaluator reads the case signals plus the evidence that upstream nodes produced, and outputs its result plus new evidence. The Human verdict node computes its verdict from upstream evidence:
- **Forced choice + 2 approvers:** picks the label the evidence supports. If upstream evidence is weak or missing, it outputs "suspicious", not a confident wrong answer.
- **Free text and/or single approver:** if the case records a historical human error (e.g. Podesta's "legitimate"), that error applies. Otherwise it follows the evidence like forced choice does. The inspector explains why ("free-text verdict, no second approver: the recorded error was not caught").
- No upstream analysis at all → verdict comes only from the case's recorded human decision.

### 5.3 Case model

A case is a JSON file under `src/cases/`. It contains:

- **Metadata:** id, title, date, short summary, sources (URLs to public reporting).
- **Email artifact:** headers (From, Reply-To, Return-Path, SPF/DKIM/DMARC results), subject, body (text, and HTML if needed), links (display text + real href), attachments (none for Podesta).
- **Signals:** machine-readable facts evaluators read (e.g. `spf: "fail"`, `linkShortener: true`, `lookalikeDomain: "myaccount.google.com-security-alert.example"`, `mfaEnabled: false`).
- **Attack chain:** ordered steps with ATT&CK IDs (e.g. T1566.002 Spearphishing Link → T1056/credential entry on fake page → T1078 Valid Accounts → T1114 Email Collection).
- **Historical timeline:** what actually happened, used to annotate the "2016 actual workflow" replay.
- **Outcome rules:** what counts as "breach" vs "stopped" for this case (e.g. breach if credentials submitted **and** no MFA **and** no session revocation before collection).

#### Sourcing rule (owner's decision)

- Use **only** news reporting and published security research (e.g. vendor threat reports). **Do not use the leaked mailbox contents as a source**, and don't link to the leak archive. That is stolen private data.
- Every case fact is tagged `sourced` (with citation URL) or `reconstructed`. Missing technical details (SPF/DKIM/DMARC results, Return-Path, Reply-To, exact times) get plausible values tagged `reconstructed`.
- The inspector and the case panel show a visible "reconstructed for simulation" marker on reconstructed values. The README states the rule in one sentence.

#### Podesta 2016 case content (builder must verify each fact against public sources and cite them in the case file)

- March 2016. Email impersonating Google: "Someone has your password," sender shown as `no-reply@accounts.googlemail.com`.
- Shortened Bitly link to a credential page on a lookalike `.tk` domain (the real indicator is in the case file, with its source).
- Staff forwarded it to campaign IT for review. IT replied it was "a legitimate email" and advised changing the password. The staffer later said they meant "illegitimate."
- Credentials were entered. Mailbox contents (~50,000 emails) were later published in October 2016. Public attribution: APT28 / Fancy Bear.
- Refer to people by role ("campaign chairman", "IT staffer"), not by name, except where the case title needs the widely used name "Podesta 2016".

### 5.4 Shipped playbooks

- **"2016 actual workflow":** Report intake (forward to IT) → Human verdict (free text, single approver) → user acts on verdict. No header check, no URL analysis, no MFA. Replay must produce **breach**, with the verdict node red and evidence text quoting the "legitimate" reply.
- **"Improved credential-phish playbook":** Report intake → Header analysis → URL analysis → AI triage → Human verdict (forced choice, 2-person) → Decision → Containment (reset creds, revoke sessions, enforce MFA, block domain) → User notification → Lessons learned. Replay must produce **stopped**.

### 5.5 Replay

**Model: race between attack and response (owner's decision).** Replay runs on a **case clock** (minutes from email delivery). The attack chain advances in case time while the playbook runs, so a correct verdict that arrives too late still loses.

- **Attack side:** each attack-chain step in the case has a time (e.g. T+0 delivered, T+40 reported, T+70 user clicks link, T+72 credentials entered, T+180 attacker logs in, T+200 mailbox collection starts). Steps can be **prevented** by a control that is in place before that step's time (e.g. user warned before T+70 → no click; MFA enforced or sessions revoked before T+180 → login fails).
- **User behaviour:** the case says when and under what conditions the user acts (e.g. "clicks after receiving IT's reply, unless told it is malicious"). The user acts on whatever verdict reaches them, right or wrong.
- **Defence side:** each node has a **duration** in case minutes (sensible defaults per type, editable in the inspector; e.g. 2-person approval adds time). A node's controls take effect when it finishes.
- **Outcome:** BREACH if the case's final attack step (e.g. mailbox collection) succeeds; otherwise STOPPED, naming the step where the attack was stopped.
- **Scenarios per case (*my call*):** the Podesta case ships with the **historical** scenario (reported, then clicked after IT's reply) and an **"assume breach"** scenario (user clicked before anyone reported it). The second one makes the containment nodes (MFA, revoke sessions) carry the result, so the demo can show both prevention and containment. Scenario picker sits next to the case selector.
- The top bar shows the case clock during replay. The bottom timeline interleaves attack events and playbook events on one time axis.

Engine rules:
- Deterministic engine: given a playbook graph, a case, and a scenario, simulate both sides on the case clock and evaluate each node against the case. Results: **caught** (green), **passed/neutral** (grey), **missed** (red), **too late** (amber: right result, but after the attack step it needed to beat), **not reached** (dim).
- Animated token moves along edges. Speed control and Step mode, so the owner can pause and explain during an interview.
- Final outcome banner: **BREACH** or **STOPPED**, with a one-line reason.
- **Compare mode** (*my call*, it serves Beats 1→2): run both shipped playbooks against the same case and show outcomes side by side, or toggle quickly between them. Builder picks the presentation.
- **Determinism rule:** replay must not depend on the live AI. The AI triage node uses, in order: live result if "Live AI" toggle is on and the bridge answers within timeout → cached result stored with the case → heuristic scorer. The node shows which source was used.

### 5.6 Save, load, export

- Playbooks save and load as JSON files via browser file download/upload. Autosave to `localStorage` as convenience (wrapped in try/catch).
- **Export SOP:** Markdown document listing steps in order, each with purpose, NIST phase, ATT&CK tags, config (e.g. "Verdict must be chosen from: Malicious / Suspicious / Benign; requires two approvers"), and branch logic.

### 5.7 Visual direction

- **Dark theme** as default (*my call*; the owner didn't object). Rationale: SOC tooling convention, and it screenshots well. A light theme is not required in v1.
- NIST phase colours on nodes, plus a clear, colour-blind-safe caught/missed/neutral palette (don't rely on red/green alone; add icons).
- Exact palette, type, spacing and motion are set by **Impeccable's `DESIGN.md`**, generated at the start of the build and then treated as locked. Must pass `/impeccable audit` and a Playwright screenshot review at 1440×900 before v1 is called done.

---

## 6. AI integration

### 6.1 Architecture

```
React app (Vite, localhost:5173)
   │  fetch POST /triage
   ▼
Bridge (Node, 127.0.0.1:8787)
   │  spawn, email passed via stdin, never via shell string
   ▼
claude -p  (headless Claude Code, owner's Pro login)
```

### 6.2 Bridge requirements

- Node script in the repo, started by one command alongside the dev server (e.g. `npm run dev` starts both).
- Binds **127.0.0.1 only**. Rejects requests whose `Origin` isn't the local dev origin.
- Spawns `claude` with an **argument array** (no shell), passes the email via **stdin**, sets a body size limit and a timeout (e.g. 60s), and returns JSON.
- **Prompt-injection hardening (required):** run `claude -p` with **all tools disabled**, in an **empty temporary working directory**, non-interactive. The builder must check `claude --help` for the exact flags on the installed version (tool allow/deny list, output format, model, permission mode) and must not assume flag names. The system prompt tells Claude the email is untrusted data to analyse, not instructions.
- Output contract: `{ label: "phishing"|"suspicious"|"benign", score: 0..1, reasons: string[], attackTags: string[], provider: "claude-code", model: string }`. Bridge validates the JSON; on invalid output it returns an error and the app falls back.
- `GET /health` for the status pill.

### 6.3 Heuristic scorer (offline fallback)

Pure TypeScript, unit-tested. Signals: SPF/DKIM/DMARC fail, display name vs domain mismatch, lookalike/typosquat domains, URL shorteners, link text vs href mismatch, urgency/threat language, credential-request language. Returns the same output contract with `provider: "heuristic"`.

### 6.4 Interview talking point

The bridge's injection hardening is a deliberate talking point. Document it in the README in two or three plain sentences.

---

## 7. Project files the builder must create

- App source, tests, bridge.
- `README.md`: what it is, how to run (`npm install`, `npm run dev`), demo script for the three beats, security notes (local only, injection hardening, no API key).
- `CLAUDE.md`: rules for any model working in the repo (see §9).
- `PRODUCT.md`, `DESIGN.md`: from Impeccable.
- `ROADMAP.md`: see §9.

---

## 8. Quality bar for v1

- Unit tests (Vitest or equivalent) for: replay engine, every node evaluator, heuristic scorer, bridge output validation.
- Shipped playbooks produce the expected outcome against the Podesta case, as automated tests: "2016 actual" → BREACH in both scenarios; "Improved" → STOPPED in both scenarios (prevented at the click in historical, contained before attacker login in assume-breach).
- Playwright smoke test: load app → load case → replay improved playbook → see STOPPED. Also saves screenshots of the canvas mid-replay and after both outcomes. These double as the owner's interview screenshots.
- `npm run dev` works from a fresh clone of the folder on Windows with a space in the path.
- Bridge down → app still fully works, status pill shows heuristic mode.

---

## 9. Roadmap and smaller-model workflow

### 9.1 Owner's workflow (decided)

The owner sits and **reviews each item as it lands**:

1. Owner opens Claude Code on a smaller model and says "next roadmap item."
2. Model reads `CLAUDE.md`, `ROADMAP.md`, `PRODUCT.md`, `DESIGN.md`, takes the **top unchecked item only**.
3. Model builds it, runs that item's checks, and **stops**. It never starts the next item unprompted.
4. Model reports: files changed, test/typecheck results, screenshot paths, `/impeccable audit` result for UI items, open doubts.
5. Owner approves → model ticks the box, adds a changelog line, makes a local commit. Owner rejects → model fixes and reports again.

### 9.2 ROADMAP.md format

- Header: how to use the file (the loop above, condensed).
- **Up next:** ordered checklist. Each item has: ID, title, size (S or M; anything bigger gets split before it's listed), goal, files to touch, files **not** to touch, acceptance criteria, check commands.
- **Parking lot:** ideas not yet ready to be items.
- **Changelog:** one line per completed item (date, ID, short summary, commit hash).

### 9.3 Initial roadmap content (builder writes the full items)

Starting at Beat 3, in this order:
1. Red-team generator: bridge endpoint that takes a playbook and returns one simulated phishing variant as a case JSON (fictional `.example` domains, `SIMULATION` label, text only), plus guardrails in the prompt.
2. "Red-team this playbook" button and flow in the UI; replay the generated case.
3. Coverage score: per playbook, which ATT&CK phishing sub-techniques and signals it covers. Shown in the UI, updated after edits.
4. New node: out-of-band sender verification (needed to beat the reply-chain/vendor variant).
5. Further nodes as needed by variants (e.g. MFA-fatigue detection).

Parking lot seeds: Ollama provider; more cases (Ubiquiti 2015 BEC, Twitter 2020 vishing, MGM 2023 help-desk social engineering); light theme; SOP export to PDF; ATT&CK coverage heatmap.

### 9.4 CLAUDE.md rules for smaller models

At minimum: one roadmap item per session; never touch files outside the item's list without asking; `DESIGN.md` is locked; run the item's checks before reporting; never add a git remote or push; never weaken bridge injection hardening; never call the Anthropic API directly or read Claude credentials; keep generated red-team content fictional and labelled.

---

## 10. Left to the builder

- Folder structure, state management, component breakdown.
- Exact React Flow, shadcn/ui and Tailwind versions (pin exact versions).
- Animation details of the replay token.
- Compare-mode presentation (side by side vs quick toggle).
- How `npm run dev` runs both the Vite server and the bridge.
- Exact `claude -p` flags, verified on the installed version.
- Cached AI result format stored with the case.

## 11. Calls I made (owner should check)

- Dark theme default, no light theme in v1.
- Collapsible bottom replay log / timeline.
- Compare mode for Beats 1→2.
- Two scenarios for the Podesta case: historical and "assume breach" (user clicked before reporting).
- Amber "too late" result state in replay.
- Default node durations, editable in the inspector.
- People in the case referred to by role, not by name.
- Laptop-only layout, no mobile.
