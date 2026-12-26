# frontend-next — agent rules

Read first: `../DESIGN.md` (design idea and rules), `README.md` (commands, FEK copies), the register `src/design/register.mdx` (Storybook `Register`).

## Plan before code

1. Plan every new component (Layouts, Atoms, Molecules, Organisms), Lab page with its guide, and token file first: add its register row in the table of its level (ID, file relative to `src/components/`, story title, catalogue number such as `61` or `none`, status `draft`) and commit the plan before the code. A Pages story or convention is planned in its lif item, not in the register. Props go in the JSDoc of the component, not in the register. `pnpm test` fails on a `Layouts/`, `Atoms/`, `Molecules/` or `Organisms/` story whose register row lacks the story title or the planned file.
2. A renamed part changes its register row in the same commit. The ID stays on a rename and on a level change. A part merged into a wider part retires its ID; the wider part gets its own ID.
3. Status vocabulary: `draft`, `active`, `deprecated`, `retired`. The commit that lands the code with green gates sets the status to `active`. A removed part becomes `retired`; its ID stays.
4. Build nothing that an existing part plus a prop or a composition already does.

## Reuse ladder

1. A part in `src/components/` (check the register).
2. A FEK copy or FEK registry item (`README.md`); keep the FEK name.
3. A native element (`<progress>`, `<dialog>`, `<details>`).
4. An installed package (Base UI, lucide-react).
5. Only then an own build; the register row names the reason.

## Names

- A name is the PascalCase name of the UI catalogue (Jesús Iniesta, "UI component naming guide: 170 web and mobile patterns", https://jesusiniesta.es/blog/ui-component-naming-guide-170-web-mobile-patterns): `ToggleGroup`, `DropdownMenu`, `StatusIndicator`. A part that binds lif data starts with a domain noun: `ItemTable`, `ItemRow`. A FEK copy keeps its FEK name.
- Vocabulary: the register names and the catalogue above are the source for everyone. Maintainers also have the project glossary in the workspace `okf/` folder, which maps each catalogue name to the lif name and the owner's words (aliases: ButtonGroup, kebab menu, dot, ...): run `okf glossary show <word>` there before you name a part; a discouraged name points to the right term.
- No `Base`, `Generic`, `Enhanced`, `Wrapper`, `Custom`, `New`, `V2`, `Container`, `Component`; no abbreviations.
- File in kebab-case equals the component (`item-row.tsx` exports `ItemRow`); one component per file; its story beside it (`item-row.stories.tsx`).
- Register ID is dotted: `lif.<level>.<kebab-name>` (ADR-0009).

## Levels and placement

- Tiers, from the bottom: Foundations (rank 0, token pages), Layouts (rank 0, frames with named slots, no domain), Atoms (1), Molecules (2), Organisms (3), Pages (4, the routes in `src/routes/`). The definitions are in the register `src/design/register.mdx`.
- The level is the first part of the story title (`Organisms/ItemToolbar`), not the folder. A route is a Page by its path. A component file without a ranked story has no level; only the FEK copies (`README.md`) may stay so.
- A level change needs a register commit and a reviewer's OK; never lower the level to clear a baseline.
- Item result views are Organisms: `ItemRow`, `ItemList`, `ItemTable`, `ItemTree`, `ItemRoadmap`. `ItemRow` became one on the `GridRow` molecule by the level change rule.
- Folders follow the domain, not the level. `src/components/ui/` holds parts without lif knowledge (plain-value props: `Button`, `ProgressBar`, `Stack`, FEK `surface`, `drawer`). `src/components/<domain>/` holds parts that know items or the workflow (`item/`, `find/`, `item-detail/`).
- Imports go down only: a part imports parts of its own rank or below; type-only imports are free.
- Raw primitives (`<button>`, `<input>`, `<select>`, `<textarea>`) only in Layouts and Atoms.
- Compose only: an Organism or a Page defines nothing inline. It renders registered parts only: no lowercase element (`<div>`, `<p>`), no `className`, no `style`, and one function that returns JSX per file. Markup it needs becomes a Layout, Atom or Molecule first.
- A view (a route `component` in `src/router.tsx`, by name or through `lazyRouteComponent`) returns a Layout at its root (`SplitView`, `AppShell`) (`pnpm lint`, page-root).
- `pnpm lint` checks these tier rules (`scripts/lint-tiers.mjs`); every violation fails, there is no baseline.
- Status, type and priority names come from `useWorkflow()`, never as literals (`pnpm lint`).
- An item status shows as an `Icon` glyph (shape and colour). A `StatusIndicator` dot shows only a live state, and only next to a written name.
- `Button`: `appearance` is the look (`ghost`, `outline`, `primary`, `link`, `danger`, `title`; `primary` is the one filled look, the main action of a dialog; `title` is a heading that is a button); the variant (text, icon-text, icon) follows from the content and is never set.
- A selected option shows a grey wash plus a cue that is not colour (bold text, an inset ring); the brand colour stays for primary actions. Exception: a quick-filter toggle (ReadyToggle) takes the accent tint plus a ring (owner pick, toolbar look A, 2026-12-20).
- A new view gets a story in the area `Pages` on sample data (`src/testing/fake-client.ts`). It follows a convention or adds one.

## Stories and MDX

- Title = level/Name (`Atoms/Button`). Areas are the `storySort` list in `.storybook/preview.tsx`; `pnpm test` rejects any other title start. `Lab/<topic>` holds open owner choices. `DESIGN.md` and `PRODUCT.md` stay in the repository root.
- Atom story exports follow the axes: `Default`, `Variants`, `Appearance`, `Sizes`, `States`, `Composition`.
- Layout, Molecule, Organism and Page story exports: `Default` first and always, exactly what the parent composes (a Page: its normal view); then `var<Name>` (variants), `state<Name>` (states), `interaction<Name>` (interaction proofs), in this order (`pnpm test`).
- The name after the prefix says what is in that state or variant: `stateItemExpanded`, `stateRowSelected`, not `stateExpanded`, `stateSelected`.
- Part Docs page: one MDX beside the story (`button.mdx` next to `button.stories.tsx`), `<Meta of={Stories} />`, no `autodocs` tag. Sections in this order: `## Purpose` (what it is for and what not), `## Preview` (`<Canvas of>` and `<Controls of>` of Default), `## Composition` (generated, see below), `## Decisions & Information` (the single home of part decisions and facts), `## Variants` and `## States` (one `### <Name>` per var or state story, Atoms per axis story, each with `#### Purpose`, `#### Preview`, `#### Decisions & Information`; the line "None." when there is none), `## Accessibility` (keyboard, screen reader, touch target; every interaction story as `<Canvas of>`), `## Properties` (`<ArgTypes of={Stories.Default} />`) (`pnpm test`, R12).
- Page Docs page: one MDX beside the route (`src/routes/items.mdx` next to `items.stories.tsx`), sections `## Purpose`, `## Preview` (`<Canvas of>` of Default), `## Composition` (generated), `## Decisions & Information`, `## States` (every var and state story as a `### <Name>` block), `## Accessibility` (landmarks, heading, keys, the interaction stories), `## URL and data` (the search parameters and what the page loads) (`pnpm test`, R12).
- `## Composition` holds the diagram `node scripts/gen-composition.mjs` writes from the import tree between the AUTOGEN markers: the parts a part uses, the parts and pages that use it, the literal props on each edge. Never edit it by hand; run the script after an import change (`pnpm lint` runs `--check`).
- Every prop of a part has a JSDoc comment on its props type; the Properties table shows it, the MDX holds no prop prose (`pnpm test`).
- The register is the Storybook area `Register`, first in the sidebar (`src/design/register.mdx`).
- In every level area the Overview page is the first sidebar entry: storySort lists `['Overview', '*']` after the area (`pnpm test`).
- Each level area has an Overview page (`<Meta title="Atoms/Overview" />`). In the sidebar a part's page shows as `Docs` (Storybook's name) and a level's page as `Overview`.
- `pnpm test` checks exports and MDX pages; today's misses are frozen in `src/design/design-baseline.json`, which only shrinks, also against its reference (as for the tier baseline): remove an entry when you fix it.
- Conventions are MDX pages in `src/design/conventions/` (area `Conventions`). Each has the sections Purpose, Scope, Behaviour, Exceptions, Proof, Components; the proof is an e2e spec and an embedded story. Link a new page from `DESIGN.md`.
- Component stories: `const meta = { ..., component: Part } satisfies Meta<typeof Part>`; callback args are `fn()`, never `action`; a `render` that calls a hook is a named function; a prop typed as a literal union gets `argTypes.<prop>` with `options` and `control: 'radio'` up to 5 values, `'select'` from 6.
- Viewports: the presets Phone, Tablet and Desktop come from `src/lib/breakpoints.ts` (Tailwind `md` 48rem, `lg` 64rem), also for Playwright. A story picks one only with `globals: { viewport: { value: 'phone' } }`; no `parameters.viewport`, no sizes (`pnpm test`, R7).
- Breakpoints in code read `src/lib/breakpoints.ts`, never a literal width.
- A Pages story sets `parameters.app` (`url`, `rows`); the global `withApp` decorator renders the router, client and stores. No story-local router, provider or decorators.
- A part with links (the navigation) sets `parameters.router` (`{ url }`) in its story; `withApp` renders it as the root route of a router at that URL. No story-local router (`pnpm test:stories` fails without it: a Link needs a router).
- Sample data only from `src/testing/`. Every story passes axe (addon-a11y, `test: 'error'`) in light and dark.
- A story switches an axe rule off only with a comment that names the lif item fixing the cause.
- A Lab page holds no value: it sets `data-*` attributes whose values live in a Storybook-only token file (`src/styles/lab.css`, imported from `.storybook/storybook.css`). When the owner picks, the winner moves to the defaults in `src/styles/`, and the option, the Lab page and the file are deleted.

## Tokens

- Values only in `src/styles/`: `fek-theme.css` (FEK names, palette values), `ctp-tones.css` (workflow tones), `lif-theme.css` (lif roles, fonts, sizes, motion). Colour and token rules: `../DESIGN.md` Do's and Don'ts.
- Use semantic names (`bg-canvas`, `text-text-faint`, `h-(--control-height)`); `--ctp-*` only through `colorValue()`. No fixed control heights (`h-7`, `min-h-9`): `--control-height` gives 44 px under a coarse pointer.
- Every target is at least 44 px under a coarse pointer (`--control-height`, `--row-height`, or the hit area of a small `Button`). A `link` button inside a line of text is exempt (WCAG 2.5.8 inline).

## Checks

Scoped while working: `pnpm lint`, `pnpm vitest run --project unit <files>`, `pnpm vitest run --project stories-light --project stories-dark <dir>`. Gates: `pnpm lint`, `pnpm test` (it holds the design conformance test), `pnpm test:stories`. Before merge: `pnpm verify` runs all gates. `pnpm size` measures the files in `dist/`: run `pnpm build` right before it, else it measures an old build.
