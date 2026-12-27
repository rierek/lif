# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Primary: a person who already plans in lif from the terminal or an editor: a developer or solo maintainer, keyboard-first, used to terminal speed. Opens the web UI to re-enter the work, to see and plan across many items, and on the phone to look something up or capture a thought on the way.
- Secondary (open, see Capabilities and Constraints): people who use lif for non-software work (personal tasks, home lab, writing and research).
- Not a web user: coding agents and scripts. They use the CLI (`lif prime`, `--json`) and GraphQL. Their changes appear live in the web UI while a person works there.
- Jobs: arrive and see where work stands; find and read one item; capture on the way; edit fields and body; organise and plan (parent, order, dependencies, many items at once); fix what the integrity check reports.
- Known real users: the maintainer, and a community contributor with about 2,100 items and deep trees who works only in planning.

## Product Purpose

Lif is a lightweight, Markdown-native work tracker for humans, AI agents and automation. Every item is one Markdown file with YAML front matter, versioned with Git next to the code.

The web UI lets a person do every planning job in the browser, on the desk and on the phone, that the CLI and the TUI allow, with the same result on the same files. Success:

- No job forces the terminal; parity is counted on the capability list of the CLI and the TUI.
- On arrival the user sees within seconds what runs, what is stuck and what is next.
- Planning offers only what the project's rules allow, and every refusal names its fix.
- No write loses a change made elsewhere.

## Positioning

Unlike Linear, Jira or Notion, lif has no account, no hosted state, no people and no dates: the item file is the whole record, versioned in Git next to the code. The web UI is one window onto files that people and agents change at the same time. Workflow, vocabulary and colours belong to each project; presets are starting points, not a workflow engine.

## Operating Context

- Surfaces in design scope: the web UI (Operate), the docs site (Read), the docs start page (Persuade). The CLI and the TUI are the behaviour reference; the TUI is the reference implementation (TUI reference spec).
- `lif-serve` serves one store, on loopback (`127.0.0.1:8080`) by default. Remote access runs through a proxy or Tailscale and needs an access token.
- The phone uses the web UI installed as a PWA, paired by code, online only; a paired phone stays signed in for 30 days, renewed on use, and is removable one by one.
- Files change underneath: the CLI, the TUI, editors and agents write while the page is open; changes arrive live within about a second.
- Real stores reach 2,000+ items with deep trees.
- The server reads `.lif.yml` at start; a config change needs a restart of `lif-serve`.

## Capabilities and Constraints

- Item fields: title, status, type, priority, tags, at most one parent, `blocking` and `blocked_by`, order, created and updated time, a Markdown body and free extra keys. There is no assignee, due date, estimate, comment or history.
- Statuses, types, priorities, their order and their colours come from the project's `.lif.yml`; their number and the depth of the tree are open. Colours are Catppuccin tone names or `#rrggbb`; an unknown colour is neutral grey. The UI hard-codes no status name and never hides an item because of its status.
- Planning views: ready, roadmap, integrity check, board, and Waves as a graph where dependencies are drawn and removed. The list is a table with status sections and the roadmap is the nested tree; details open beside the list (drawer on the desk, bottom sheet on the phone); bulk changes on the desk; a command palette.
- The server validates every write (rank rule, valid values, cycles) and computes search, ready, blocked, roadmap, integrity and Waves. The UI offers only allowed actions and only displays derived views.
- Every write carries the version of the file it was based on. A conflict is shown, never resolved silently. Text the user is typing is never overwritten by a live change. The list does not move under the pointer.
- Delete moves an item to the trash and names the items that link to it; only emptying the trash removes it. Archive keeps a finished item out of the way.
- No agent area: the web UI handles item files only and never needs or shows hub features.
- Remote media in item descriptions load only on click, behind a placeholder that names the host.
- Heavy parts (editor, graph) load on demand; first-load size and render time of a large store are guarded.
- Shared parts first: a proven frontend kit (FEK) part comes before an own build.
- Terms: "item" is the unit of work and the word the UI uses; "Liff" is the Markdown file that stores an item, used only where the file is meant. Fixed terms: PWA, pairing, Waves, ready, roadmap, integrity check, archive, scrap. The product is "Lif" in prose, the command is `lif`.
- Decided: the entry view is Start (or a saved view set as home page); an item opens in the drawer, which expands to the full width; the density is compact.
- Open decisions: whether non-software use cases are a design target of the web UI.

## Brand Commitments

- Name "Lif"; tagline "Plan in Markdown. Keep it in Git."
- Interface language English.
- Workflow colours across CLI, TUI and web come from one Catppuccin table: `latte` in light, `mocha` in dark. `display.theme` picks the flavour in the CLI and the TUI only. Surfaces and accent of the web UI are its own; the exact web tokens belong to DESIGN.md. The config colours as Catppuccin tone names are a data contract.
- Voice: short, plain, active sentences. Community copy speaks as the maintainer in the first person singular ("I").
- Open source, one maintainer; an independent continuation of `hmans/beans`, credited to it, not a hostile fork.

## Evidence on Hand

- Behaviour reference: the TUI and its reference spec; the command reference on the docs site.
- Screens: the user page `wiki/reference/web-ui.md`, the wireframe kit of the rebuild (public copy `site/public/lab/web-ui/wireframes/`), the Lab page `wiki/lab/web-ui.mdx`.
- Open questions and community answers: GitHub discussions #25 (web UI rebuild) and #21 ("How do you use lif?").
- Real data: any lif store, for example `lif roadmap --json` or `lif list --json`.
- Measured: backlog render at 2,107 items 21.1 s in the web UI before 0.24, 0.45 s with the contributor's performance branch.
- Logo and banner: `wiki/assets/lif-logo.webp`, `wiki/assets/lif-banner.webp`; screenshots of the web UI in `site/public/media/` and `wiki/screenshots/`.
- Docs site: https://rierek.github.io/lif/ (source `wiki/`).
- Absent: user research beyond the maintainer and one contributor, analytics, usage counts, customer quotes, pricing, benchmarks. Never invent them.

## Product Principles

1. The file is the truth: the UI shows what is on disk and never overwrites what it has not seen.
2. Same job, same result: nothing the CLI or the TUI can do is out of reach in the browser.
3. The project defines the workflow: vocabulary, order and colours come from its configuration.
4. Re-entry first: what matters now stands out, done work recedes, details open beside the list.
5. Rules guide, not punish: offer only what is allowed, and every error names its fix.

## Accessibility & Inclusion

- Target WCAG 2.2 AA.
- Every action has a keyboard way and a touch way; drag and drop is never the only way.
- Colour never carries meaning alone, because project colours may fail contrast; pair it with text, a letter or an icon.
- Visible focus with at least 3:1 contrast; tap targets of at least 44 px on the phone.
- Motion respects the reduced-motion setting.
