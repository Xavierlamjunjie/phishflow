# PhishFlow: 45–60 second internship demo

A captioned screen recording for internship applications. It shows one documented failure, one fix, and one simulated outcome explained step by step, and it says plainly who did what. The captions are in `internship-demo.srt`, next to this file.

Every case time below is a **simulated case minute** counted from email delivery (`T+0`). The times are **reconstructed for the simulation**. They are not the real 2016 timeline. All numbers were checked against `simulate()` on 2026-11-28, after Fix 1 (warning delivery) and Fix 2 (AI reading). If the engine or the shipped playbooks change, run them again before you record (see "Check the numbers" at the end).

## The one outcome to explain: assume breach, improved playbook

The user clicked the link at **T+10**, before anyone reported the email. Warning the user can no longer help, because the click has already happened. What still matters is whether containment finishes before the attacker uses the stolen password.

| Case time | What happens | Why |
|---|---|---|
| T+10 | User clicks the link (happened) | Scenario: clicked before any report |
| T+12 | Credentials entered on the fake page (happened) | 2 min after the click |
| T+40 | Report arrives; analysis starts | Scenario: reported at T+40 |
| T+87 | Human verdict: malicious (two approvers) | Header, URL and AI evidence; 25 min with the second approval |
| T+102 | Containment finishes: credentials reset, sessions revoked, MFA enforced, domain blocked, email purged | 15 min step after the verdict |
| T+107 | User notification: warning sent, **too late** for the click at T+10 | A verdict alone warns nobody (Fix 1) |
| T+120 | Attacker login attempt: **blocked** by credentials reset and MFA enforced | Login is 110 min after the click; the controls had been live for **18 min** |
| — | Mailbox collection (T+140) never runs | The chain stopped at the login |

Result: **STOPPED** at "Attacker logs in". The same case through the 2016 workflow ends in **BREACH**: login at T+120 and mailbox collected at T+140.

Say it in one breath: *"The click already happened, so the race is containment against the attacker's login. Containment lands at simulated minute 102, the login comes at 120, so reset credentials and MFA block it with 18 minutes to spare."*

## Shot list and captions (about 58 s)

Speed: the app replays at 1×, at about 17–23 s per run, which is too slow for three runs. Record at 4×, or use Step, and cut between beats in the editor. Keep the clock visible in every shot.

| Time | On screen | Caption (as in the .srt) |
|---|---|---|
| 0:00–0:05 | Main screen, improved playbook, top bar visible | PhishFlow: a phishing-response playbook raced against a documented case on one clock. SIMULATION · reconstructed times |
| 0:05–0:14 | Compare → open "2016 actual workflow" → Historical → Replay to the BREACH banner | 2016 workflow: IT replies "This is a legitimate email." (sourced). Simulated click T+65 → mailbox collected T+195: BREACH |
| 0:14–0:22 | Open "Improved" → Historical → Replay; pause at T+87 on Human verdict | Improved: header, URL and AI checks feed a two-person human verdict: malicious at T+87 |
| 0:22–0:29 | Continue to T+107; STOPPED banner | The verdict alone warns no one. User notification warns the user at T+107; the click never happens. STOPPED |
| 0:29–0:45 | Scenario → Assume breach → Replay; pause at T+102, then T+120; select Containment | Assume breach: the user clicked at T+10. Containment finishes at T+102: credentials reset, MFA enforced. Login at T+120 blocked, 18 min lead. STOPPED |
| 0:45–0:51 | Select AI triage; show the Label / Evidence / Case rows | AI triage is advisory: phishing 0.98, counted above the 0.70 threshold. A human verdict decides. One case, not an accuracy claim |
| 0:51–0:58 | Title card: credits | Credits: see below |

## Credits (use as the last card and in the application text)

Fill in your name. Keep the split honest, and change it if your own records say otherwise.

> **PhishFlow** by **[Your name]**: product idea, case research and sourcing, design rulings, acceptance criteria, and review and approval of every change.
> Code was written and reviewed with AI coding assistants (**Claude Code** and **Codex**), working one change at a time under the owner's review.
> In the app, AI triage is a **cached result from Claude** (via Claude Code), shown as advisory input only. A human verdict node makes every decision.

Don't say "built by AI" or "AI-powered detection". Don't quote an accuracy figure. The demo shows one case, and one case measures nothing.

## Before you record

- **Offline vs live AI.** Record with **Live AI off**. The top bar then reads `Bridge offline · cached`, the AI triage node shows "Cached · claude-opus-5-5", and the run is the same every time. Live AI needs the local bridge (`npm run dev`) and your own `claude` login. It asks Claude Code through `claude -p` with all tools disabled, and it can be slower or degrade. If you show it, say so on screen and use a separate take.
- **Data flow, one line for the caption or voice-over:** the case file and playbooks are local JSON, the replay engine runs in the browser, and AI triage uses a live answer, then the cached answer stored with the case, then a built-in heuristic, in that order. The AI node names the source it used.
- Run `npm run dev:web` only, open `http://localhost:5173` at a 1440×900 window, and clear site data (or use a fresh profile) so the shipped improved playbook loads.
- Stop the dev server afterwards, and check that nothing is still listening on 5173 or 8787.
- Sourcing: show the people by role only ("campaign chairman", "IT helpdesk"). Never show or link the leaked mailbox. "Podesta 2016" is the only name on screen.

## Optional later

- **Edited-playbook comparison** (checked): set Containment's duration to 34 min, so it finishes at T+121, and replay Assume breach. The attacker **logs in at T+120**, one minute before containment, but **mailbox collection at T+140 is blocked** by sessions revoked and credentials reset. The result is still STOPPED, now at "Mailbox collected". It shows that the race is about minutes, not about having the right controls.
- **Short incident handoff:** File → Export SOP from the improved playbook, shown for 5 s as "what the next analyst gets".

## Check the numbers

The numbers above come from running `simulate()` on both shipped playbooks in both scenarios, plus the 34-minute containment edit, with the cached AI result. Re-run that check after any change to `src/domain/`, `src/cases/` or `src/playbooks/`. The unit tests in `tests/unit/replay.test.ts` pin T+65/T+195 (2016 historical), T+107 (improved historical), and T+102/T+120 (improved assume breach).
