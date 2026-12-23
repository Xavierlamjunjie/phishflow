# PhishFlow

PhishFlow is a phishing response simulator. Start with a suspicious email and follow what happens as the response team investigates, warns the person who received it, and tries to secure the account. Edit the steps or change how long they take, then replay the same incident to see what changes.

**A correct verdict that arrives too late can still lose.**

[Watch the 95-second demo](docs/demo/phishflow-demo.mp4) (captions, no sound). It shows a breach, a live AI reading, and what changes when containment is 19 minutes slower.

![Side-by-side comparison of two playbooks in the Assume breach scenario. The historical workflow ends in mailbox collection and the improved workflow blocks login.](docs/screenshots/compare.png)

Both playbooks start with the same scenario. The recipient has already clicked the link and entered their password. The historical workflow ends in mailbox collection. The improved workflow blocks the attacker's login. These results come from a simulated timeline.

[Run PhishFlow locally](#run-locally) · [Follow the walkthrough](#try-the-two-scenarios) · [Read the simulation assumptions](#what-the-simulation-assumes)

## Run locally

Use Node.js 22 or later and npm 10. The project was tested on Windows 11.

```sh
npm ci
npm run dev:web
```

Open [PhishFlow on localhost](http://localhost:5173). The browser app runs with the included case and playbooks. Leave **Live AI** off for a repeatable offline run.

## Try the two scenarios

**Compare** runs the two included playbooks against the selected scenario. Use **Open on canvas** to edit one, **Replay** to run it, and **Step** to advance one event at a time. Select a step to see when it ran, what evidence it found, and why its result changed.

1. **Historical.** The recipient waits for a reply from IT. Open **2016 actual workflow** and replay it. IT calls the email legitimate, the recipient clicks, and the attacker collects the mailbox. Open the **Improved credential-phish playbook** and replay the same scenario. The simulated analyst records a malicious verdict at T+87. The warning reaches the recipient at T+107, and they never click.
2. **Assume breach.** The recipient clicks at T+10 and enters their password before the report reaches IT. In the improved playbook, containment takes effect at T+102 and blocks the login attempt at T+120. Password reset and multifactor authentication (MFA) are the controls that stop the login in this run.
3. **Change one setting.** In **Assume breach**, select **Containment**, change its duration from 15 to 34 minutes, and replay. Containment takes effect at T+121. The attacker logs in at T+120, but the replay stops mailbox collection at T+140. The first run ends in **STOPPED**. This one ends in **CONTAINED**, because the attacker got into the account before the controls took effect.

![Assume breach replay showing the early click, the blocked login, and the containment timeline.](docs/screenshots/improved-stopped.png)

Use the **File** menu to save or load a playbook as JSON, or export it as a Markdown standard operating procedure (SOP). The [recording plan](docs/demo/internship-demo.md) and [subtitle file](docs/demo/internship-demo.srt) are available for a one-minute walkthrough.

## What the simulation assumes

The included case reconstructs a phishing incident from the 2016 U.S. presidential campaign, often called **Podesta 2016**. A suspicious email was forwarded to campaign IT. The reply called it legitimate, and the mailbox was later compromised. The reply also advised changing the password and making sure two-factor authentication was turned on. The historical playbook models the reply and leaves that advice out of its simulated controls. [Reporting on the compromise](https://www.vice.com/en/article/how-hackers-broke-into-john-podesta-and-colin-powells-gmail-accounts/) · [Reporting on the IT reply](https://www.vice.com/en/article/hillarys-it-guy-was-confident-phishing-email-wasnt-a-phishing-email/)

| Part of the simulation | Assumption |
| --- | --- |
| **Timeline** | T+0 is email delivery. All times are simulated minutes. In the case model, credentials are entered 2 minutes after the click, login is attempted after 110 minutes, and mailbox collection starts after 130 minutes. |
| **Analyst verdict** | The historical misclassification repeats when the workflow uses free text or a single approver. With forced-choice input, two approvers, and analysis evidence, the simulated verdict follows the evidence. This rule models the case and does not measure how well real analysts perform. |
| **Account access** | The reported incident involved a personal Gmail account. The improved workflow assumes a managed account whose administrators can reset credentials, revoke sessions, enforce MFA, and remove affected emails. |
| **Containment** | The engine treats mailbox collection as one timed event. If the attacker logs in before containment, the replay can report that collection was prevented while the account was still exposed for part of the run. |

For example, if the case file is edited so the login attempt comes at T+15 (the app has no case editor) while containment still takes effect at T+102, the attacker gets into the account. The replay still blocks the scheduled mailbox collection at T+140. It cannot account for messages the attacker might read during those 87 simulated minutes.

The [case file](src/cases/podesta-2016.json) distinguishes facts supported by public reporting from reconstructed details such as headers and timing. The original headers were never published: the only public copy of the email is quoted inside a forwarded message. The sender address, Return-Path, and SPF, DKIM and DMARC results are reconstructed, and a display-name mismatch is recorded as unverified, so the replay adds no finding for it. Its sources are public reporting and published security research, never the leaked mailbox, which is not linked. People in the case are named by role, such as campaign chairman and IT staffer; "Podesta 2016" is the one exception, because it is the widely used case name. Further reading includes [CBS News on the phishing email](https://www.cbsnews.com/news/the-phishing-email-that-hacked-the-account-of-john-podesta), [P3ISYS’s technical analysis](https://www.p3isys.com/p3isys-tech-blog/153-podestahack), and [The Stranger’s account of the IT reply](https://www.thestranger.com/uncategorized/the-typo-that-killed-america-24744794/).

Phase labels follow NIST SP 800-61 Rev. 2 terminology, which [Rev. 3 supersedes](https://csrc.nist.gov/pubs/sp/800/61/r3/final). Selected steps carry MITRE ATT&CK technique IDs.

## How AI triage works

The optional AI step scores the case email. The inspector shows the label, how much its score contributed to the evidence, and whether its label agrees with the case. The simulated **Human verdict** step uses that evidence alongside the other checks. On the included case, the URL findings and the reconstructed header results support the same Malicious verdict without AI evidence. Without the reconstructed SPF and DMARC failures and the simulated sandbox detonation, the verdict is Suspicious, which the improved playbook still sends to containment.

![AI triage inspector showing a cached reading, its evidence weight, and agreement with the known case outcome.](docs/screenshots/ai-advisory.png)

- **Offline.** The browser uses a saved triage result if the case includes one. Otherwise, it uses a built-in rule-based scorer. The case email stays on your machine.
- **Live.** The browser sends the case email to a local bridge. Claude Code then sends it to the model provider configured for your login. If live triage fails, the app falls back to the saved result or built-in scorer and identifies the source it used.

To try **Live AI** on Windows, install the native Claude Code executable and sign in. Make sure `claude.exe` is on your PATH. The bridge launches the executable directly, so use the native executable in place of the npm `claude.cmd` shim. Start both services with `npm run dev`, open the app, and turn on **Live AI**.

### Live AI safeguards

- The bridge listens on `127.0.0.1:8787`, checks the request origin and host, and accepts one triage request at a time. Requests have a 64 KB body limit and a 40-second timeout.
- The bridge runs Claude Code with tools disabled, in a temporary working directory and without a shell. It passes the email as data on standard input. Claude Code handles its own login.
- There is no API key and no direct Anthropic API call, and the bridge never reads Claude Code's credential files. The HTTP API has no `model` field, so a caller cannot choose a model or add command-line arguments.
- Both the bridge and the browser check the structure of the response before using it. The AI step contributes evidence within the simulation. Containment happens through configured response steps.
- AI output is advisory. The AI step never contains or closes a case, and the **Human verdict** step makes the decision. Its reading counts as evidence only at or above the step's threshold, so in a playbook whose only analysis is AI triage, that reading drives the verdict's evidence strength.

In one manual check, Claude identified a prompt injection attempt embedded in the test email and returned a structured result. Disabling tools prevents the model from running them. Injected text can still influence its prediction. The automated tests use fake Claude processes or mocked responses.

## Project layout and checks

The React app uses React Flow for the playbook editor and Zustand for browser state. A TypeScript replay engine computes the timeline independently of the UI.

| Path | What it contains |
| --- | --- |
| [src/domain](src/domain) | Replay engine, evidence rules, graph validation, and playbook and SOP export |
| [src/cases](src/cases) and [src/playbooks](src/playbooks) | The included case and the two playbooks |
| [src/ai](src/ai) and [bridge](bridge) | Triage source selection and the optional Claude Code bridge |
| [tests](tests) | Replay and browser tests, including the demo walkthrough |

```sh
npm test
npm run typecheck
npx playwright install chromium
npm run e2e
```

Install Chromium once before running the browser suite. Playwright starts the web app and saves demo captures to the gitignored `screenshots/` directory. Use `npm run build` to create a production bundle and `npm run preview` to serve it locally. Start `npm run dev:bridge` separately if you want Live AI in the preview.

See the [roadmap](ROADMAP.md) for planned work and [CLAUDE.md](CLAUDE.md) for the repository’s review workflow.
