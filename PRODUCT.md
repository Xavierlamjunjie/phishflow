# Product

<!-- impeccable:product-schema 1 -->

> Written during Task 9 from the approved spec (`docs/superpowers/specs/2026-10-25-phishflow-design.md`) and the task brief. It was not written in a live interview. Facts marked *(inferred)* come from the brief rather than from the owner's own words, and the owner checks them at the Task 9 review.

## Platform

web

## Users

- **Primary: the owner.** A second-year student aiming for a blue-team internship. They drive the app live and explain each step, so the screen has to support pausing, stepping and pointing.
- **The audience that decides success: interviewers.** SOC leads, blue-team engineers and security hiring managers watching a screen-share or screenshots, about 3 minutes per demo. They know SOAR tools (Tines, Splunk SOAR, Cortex XSOAR), NIST SP 800-61 and MITRE ATT&CK. They judge two things: whether the owner thinks like a SOC analyst, and whether the owner uses AI responsibly.
- **The scene *(inferred)*.** A video call (Zoom, Teams or Meet) showing a 1440×900 laptop screen. Video compression softens thin lines, low-contrast text and small type. The interviewer is usually looking at a smaller window than the owner is.

## Product Purpose

PhishFlow is a local-only phishing-response playbook builder. The analyst lays out response steps as a node graph, then replays a real case through that graph. The replay is a **race on a case clock**: the attack chain advances in case minutes while the playbook runs, so a correct verdict that arrives too late still loses.

Success is the three-beat demo:
1. Replay Podesta 2016 through the actual 2016 workflow. It ends in a breach, and the free-text "legitimate" verdict node turns red.
2. Replay the same case through the improved playbook. It ends with the attack stopped, and each node shows its NIST phase and ATT&CK technique.
3. (Roadmap) The AI writes a phishing variant built to slip past the playbook. The owner patches the playbook and it holds again.

v1 delivers Beats 1 and 2.

## Positioning

Real SOAR tools run playbooks. PhishFlow **replays history against one**. It takes a documented real breach, puts the attacker and the defender on one clock, and evaluates every node from evidence, never from a script, so a playbook the user edits gets an honest result. The AI is an advisory node behind a mandatory human verdict, and the AI is never the decider.

## Operating Context

- Main screen (Layout A): a single-row top bar (identity, case, playbook name and scenario on the left; Replay / Step / Reset, speed, case clock and replay state in the centre; the AI provenance pill, Compare and a File menu with Save / Load / Export SOP on the right), the attack-chain strip under it, a left palette of node types grouped by NIST phase that collapses to an icon rail, the React Flow canvas in the centre, a right inspector, and a collapsible bottom timeline that interleaves attack and playbook events on one time axis.
- Domain vocabulary: NIST SP 800-61 phases (Detection & Analysis; Containment, Eradication & Recovery; Post-Incident Activity), ATT&CK technique IDs (T1566.002, T1204.001, T1056.003, T1078, T1114.002), verdicts (malicious / suspicious / benign), case-clock times (T+40), and controls (reset credentials, revoke sessions, enforce MFA, block domain, purge email).
- The owner pauses mid-replay to explain, and Step mode exists for that. Any frozen frame has to read as a finished screenshot.

## Capabilities and Constraints

- **Node kinds (9):** report intake, header analysis, URL analysis, AI triage, human verdict, decision, containment, user notification, lessons learned. Each one gets its phase from `src/domain/nodeTypes.ts`.
- **NIST phases (3):** `detection-analysis`, `containment-eradication-recovery`, `post-incident`.
- **Node result states (5)** (`NodeStatus`): `caught`, `neutral`, `missed`, `too-late`, `not-reached`. The fixed meanings are green, grey, red, amber and dim. Every state also has an icon, so colour is never the only signal.
- **Replay outcomes:** BREACH, CONTAINED (stopped only after the attacker had logged in) or STOPPED, each with a one-line reason.
- **AI provenance** is shown on the triage node: `claude-code`, `cached` or `heuristic`. Case facts are `sourced` (with URL) or `reconstructed`, and reconstructed values carry a visible "reconstructed for simulation" marker.
- Local only. No network at demo time. **Fonts and assets must work offline** (self-hosted with `@fontsource`, never a CDN).
- Stack: Vite, React 19, Tailwind v4, shadcn/ui, `@xyflow/react` 12, lucide-react.
- Dark theme is the default. The target is a 1440×900 laptop. No mobile layout and no light theme in v1.

## Brand Commitments

- Name: **PhishFlow** (working name; the owner may rename it).
- Must not look AI-generated or templated: no purple gradients, generic cards, or Inter-on-slate defaults (spec §2 anti-goal). Screenshots are the product.
- Must look credible next to Tines, Splunk SOAR and Cortex XSOAR.
- DESIGN.md is locked once the owner approves it.

## Evidence on Hand

- The case file `src/cases/podesta-2016.json`, with cited public reporting (Vice/Motherboard, CBS News, P3ISYS, The Stranger).
- Two shipped playbooks: `src/playbooks/actual-2016.json` and `src/playbooks/improved-credential-phish.json`.
- No testimonials, users, benchmarks or deployments exist, and none may be invented. The leaked mailbox contents are never a source and never linked. People are named by role, never by name; the case title "Podesta 2016" is the one exception.

## Product Principles

1. **Time is the argument.** Every result is a statement about when, not only what. The case clock and the attack/defence race have to be legible at a glance.
2. **Evidence over assertion.** A node's colour is backed by evidence text in the inspector. Sourced and reconstructed facts are always distinguishable.
3. **Humans decide.** AI output looks advisory, and the human verdict node is visibly the gate.
4. **Built to be explained.** Every paused frame is a clean screenshot, and every state reads from across a video call.
5. **Never fail live.** Offline, bridge down, or usage limit hit: the screen degrades honestly and says why.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast for all text and for meaningful non-text marks on the dark surfaces.
- Status is never conveyed by colour alone (icon plus label), so it survives colour-vision deficiency and video compression.
- Respect `prefers-reduced-motion`. The replay token's motion has a reduced-motion fallback that steps instead of glides.
