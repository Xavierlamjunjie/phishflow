---
version: 1
slug: "src-ui-app-tsx"
primary_target: "src/ui/App.tsx"
related_targets: []
---

# Main screen (Layout A)

Scope: the single PhishFlow working screen (top bar, NIST palette, React Flow canvas, inspector, incident timeline). Visitor mode: Operate.
Audience and job: the owner drives a 3-minute replay demo; interviewers judge it over a 1440x900 screen-share. Job: read, in one glance, which node caught or missed what, and when.
Constraints: offline, dark only, 11px floor, colour never the only signal, shadcn/standard controls.

## Direction contract

THESIS: The canvas is an ATT&CK-matrix sheet: every node is a cell with its NIST phase as column header and its replay result as coverage mark. It refuses the category default of rounded grey cards with a coloured icon, floating on slate.

OWN-WORLD: Warm carbon ground (hue 70) layered by tone, bone ink, bone signal as the only accent. Phases in the cool half (azure, orchid, verdigris); results are the only warm/saturated marks, each an ink/line/wash triplet plus lucide icon plus word. Square-cut 2-4px corners, square handles, smoothstep right-angle edges. Archivo on its width axis (84% bands, 100% body, 112% outcome) with Red Hat Mono for data.

STORY: The interviewer sees the attack chain fill cell by cell as the token walks the playbook, sees the verdict node go red (Beat 1) and then every node go green (Beat 2), and believes the owner reasons about time, evidence and human gates.

FIRST VIEWPORT: 48px top bar (name, playbook name, case/scenario, Replay primary, Step, Reset, case clock in bone mono, AI pill, Save/Load/Export). Left 232px palette grouped by phase bands. Centre: 52px attack-chain strip, then the dot-grid canvas at zoom 0.85 or more with phase-banded nodes, minimap as a coverage matrix. Right 320px inspector. Bottom 176px timeline, collapsible. Signature move: the attack-chain strip; motion: node resolve (line then wash, 600ms) and token travel (700ms per edge).

FORM: Own grounded direction #4 of 7 ("ATT&CK matrix sheet"), assigned by the roll. seed:54823aaaeeacaf46. Raises kept: line-form state (emission-line rail), ink/line/wash triplet discipline (centre-rail reference), time-ordered tabular rows (boarding pass/gate board), one glyph at every size (bitmap specimen), right-angle routed edges with the active line brightest (transit diagram), node codes linking timeline to canvas (event catalog).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved
- Owner review (Task 9 Step 4) has not happened; DESIGN.md is not locked yet.
- Decision node's three labelled output handles are specified in DESIGN.md but not yet drawn in the preview.
