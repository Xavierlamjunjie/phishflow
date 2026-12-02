# CLAUDE.md: rules for any model working in PhishFlow

PhishFlow is a local-only React + React Flow phishing playbook builder. It replays the Podesta 2016 case as a race between attacker and defender. AI triage goes through a local bridge to `claude -p`. v1 (Beats 1 and 2) is done. The owner is a student, reviews every change, and uses this for blue-team interviews. Follow this file exactly. If a rule here conflicts with what you think is better, do the rule and say so in your report.

## The loop: one roadmap item per session

1. Read `CLAUDE.md`, `ROADMAP.md`, `PRODUCT.md` and `DESIGN.md`.
2. Take the top unchecked item in "Up next" in `ROADMAP.md`. Only that one.
3. Build it. Touch only the files in its "Files to touch" list. Never touch its "Files NOT to touch" list. "Touch" means modify: reading and importing exports from any file is always allowed.
4. Run its check commands, plus the checks below.
5. Stop. Never start the next item. Report: files changed, test and typecheck results, screenshot paths, the `/impeccable audit` result for UI items, and open doubts.
6. Wait for the owner. Approved: commit the item locally, then make a second tiny commit, `docs: changelog <ID>`, that ticks the box and adds the Changelog line (date, ID, summary) with the first commit's hash. A commit cannot contain its own hash. Rejected: fix, then report again.

If an item needs a file that is not on its list, stop and ask. Do not widen the list yourself. If an item is bigger than it looks, stop and ask for it to be split.

## Codex and Claude review

When the owner requests this workflow, Codex prepares a proposed diff and gives Claude Code the diff, relevant project requirements, and any available check results. Claude reviews with tools disabled and returns APPROVE or REQUEST CHANGES with reasons.

Codex applies only the diff Claude approved, runs the applicable project checks, and reports the verdict and results to the owner. Submit every revision to Claude before applying it, including fixes for failed checks. If the reviewers cannot resolve a disagreement, bring the outstanding question to the owner. Local commits still require owner approval.

## Checks before reporting

Run all of these from `D:\X School\Y2T1\AI proj` and report the real output, with test counts:

- `npm test`
- `npm run typecheck`
- `npm run e2e` (Playwright starts and stops the Vite dev server itself, via `webServer` in `playwright.config.ts`. It never starts the bridge on port 8787.)
- UI items only: `/impeccable audit`, plus Playwright screenshots at 1440x900.

Never report done while any of them fails. If a failure was there before you started, say so.

## Hard rules (never break these)

- **Only the owner pushes.** The owner may add a GitHub remote and push to it. Agents commit locally, and only after the owner approves. Agents never push, force-push, or add or change a remote unless the owner asks for that specific push in the current session. Commits use the owner's GitHub noreply email (set in this repo's local git config), never a personal address.
- **`DESIGN.md` is locked.** Never edit it. Read it before any UI change. If the design must change, stop and ask the owner.
- **Never weaken the bridge hardening.** `claude -p` runs with `--safe-mode --tools ""`, `--strict-mcp-config`, `--no-session-persistence`, `--permission-prompts none`, in an empty temp cwd, with a fixed system prompt and a `--json-schema`. The input reaches it only through stdin. The arguments are an array, never a shell string, and nothing from an HTTP request ever reaches argv. Output must pass a schema check, or the bridge rejects it.
- **No `model` field in the HTTP API** (ruling R16). Never add one.
- **The bridge binds `127.0.0.1` only.** Keep the Origin check, the Host check, the 64 KB body limit, one request in flight (429 busy), the 40 s timeout (client waits 45 s) and the abort when the client closes.
- **Never call the Anthropic API directly. Never read Claude Code credential files. Never add an API key.** AI runs only through `claude -p` in the bridge.
- **AI is advisory.** AI output never contains a threat, never closes a case and never decides a verdict. The Human verdict node always decides.
- **Keep generated red-team content fictional and labelled.** `.example` domains only, a `SIMULATION` label, text only: no real brands' links, no real domains, no attachments, no executable content.
- **Sourcing rule.** Case facts come only from news reporting and published security research, never from the leaked mailbox, and the leak archive is never linked. Every case fact is tagged `sourced` (with a URL) or `reconstructed`. Name people by role, not by name ("Podesta 2016" is the one exception).
- **Claude Code usage.** Codex may invoke Claude Code only for owner-requested, tools-disabled reviews. The owner or their designated operator runs live app checks. Keep the real bridge and live triage out of automated checks.

## Code rules

- **Domain code stays React-free and tested.** `src/domain/` and `bridge/validate.ts` never import React, the DOM or `localStorage`. Every change to domain code comes with a unit test, written first.
- **The replay never shows a result before the case clock reaches it.** Follow the reveal rule in `DESIGN.md` (Execution states and the reveal rule). A node is waiting, running or "Controls applied · outcome pending" until its deciding moment. Never backdate a result.
- **Moving a node never clears replay results** (ruling R24). Edits that change the simulation (add, delete, rewire, config, duration) clear them. Moves, renames and playbook-name changes keep them.
- **Replay must not depend on the live AI.** AI triage uses, in order: live result (if Live AI is on and the bridge answers in time), then the cached result stored with the case, then the heuristic. The node shows which source it used.
- **Broken graphs fail loudly, not by hanging.** A graph with no entry, two entries, a cycle or an orphan shows an error naming the problem. A bad or foreign JSON file shows an error and leaves the current playbook unchanged.
- **`localStorage` is always wrapped in try/catch.** The app must work with it blocked.
- **Evaluators are evidence-driven.** Never write per-playbook scripted results.
- **Result colours are reserved.** Green, red and amber appear only as replay results, and each result also has an icon and a word. Use the `--pf-*` tokens, never raw colours. Nothing renders below 11px. The canvas never zooms below 1.0 (ruling R21). Dark theme only.
- **Colour tokens, fonts and icons are self-hosted.** No CDN, nothing that needs the network at demo time.

## Tests

- **Never start the real bridge in a test, and never spawn the real `claude`.** Unit tests use a fake runner, `createBridgeServer(fakeRunner)` on an ephemeral port, or `tests/unit/fixtures/fake-claude.mjs`. Client code is tested with a mocked `fetch`. Playwright specs route the bridge URL to `connectionrefused`.
- Test names say the behaviour. Do not delete or loosen an existing test to make a change pass. If an old test is now wrong, say so in your report.
- Shipped playbooks must keep their outcomes: "2016 actual" gives BREACH in both scenarios, "Improved" gives STOPPED in both.

## Libraries and dependencies

- **Use context7** (`resolve-library-id`, then `query-docs`) for React Flow (`@xyflow/react`), shadcn/ui, Tailwind v4, zustand, Vitest and Playwright APIs you are unsure of or that may have changed. It is not needed for routine Vitest `describe`/`it`/`expect`.
- **Dependency pinning:** add a package only if the item says so. Install the newest version published at least 14 days before the install date (check with `npm view <pkg> time --json`) and write it to `package.json` as an exact version, with no `^` or `~`. Commit `package-lock.json`.
- Do not use the `taste-skill` or `hallmark` skills. For UI work use `/impeccable` and `frontend-design`.

## Windows

- The project path contains spaces: `D:\X School\Y2T1\AI proj`. Quote every path in shell commands. Scripts and tests must work from that path.
- Node 22, npm 10. Python is not a dependency. Do not add one.
- If you start a dev server for a screenshot, stop it afterwards. Stop `npm run dev` with Ctrl+C. Killing it from outside can leave the `tsx` bridge process alive on port 8787, so check and kill it.

## Layout

- `src/domain/`: types, `nodeTypes.ts` (node registry), `evaluators.ts`, `evidence.ts`, `graph.ts` (validation), `replay.ts` (`simulate`), `playbookIO.ts` (`parsePlaybook`), `emailText.ts`, `sop.ts`, `heuristic.ts`.
- `src/cases/podesta-2016.json`, `src/playbooks/*.json`: shipped data.
- `src/ai/provider.ts`: `resolveTriage`, `checkBridgeHealth`.
- `src/state/`: zustand `store.ts`, `autosave.ts`.
- `src/ui/`: React components. `src/styles/tokens.css`: design tokens.
- `bridge/`: `claude.ts` (spawn and parse), `validate.ts` (output check, shared with the browser), `server.ts` (HTTP).
- `tests/unit/` (Vitest), `tests/e2e/` (Playwright).
