# frontend-next — agent rules

Read first: `../DESIGN.md` (design idea and rules), `README.md` (commands, FEK copies), the register `src/design/components.mdx` (Storybook `Foundations/Components`).

## Plan before code

1. Plan every new component (Atoms, Molecules, Organisms), Lab page with its guide, and token file first: add its register row (ID, name, level, file, story title, story exports, status `draft`) and commit the plan before the code. A Pages story or convention is planned in its lif item, not in the register. Props go in the JSDoc of the component, not in the register. `pnpm test` fails on an `Atoms/`, `Molecules/` or `Organisms/` story whose register row lacks the story title or the planned file.
2. A renamed part changes its register row in the same commit. The ID stays on a rename and on a level change.
3. Status vocabulary: `draft`, `active`, `deprecated`, `retired`. The commit that lands the code with green gates sets the status to `active`. A removed part becomes `retired`; its ID stays.
4. Build nothing that an existing part plus a prop or a composition already does.

## Reuse ladder

1. A part in `src/components/` (check the register).
2. A FEK copy or FEK registry item (`README.md`); keep the FEK name.
3. A native element (`<progress>`, `<dialog>`, `<details>`).
4. An installed package (Base UI, lucide-react).
5. Only then an own build; the register row names the reason.

## Names

- Short plain nouns from the domain or FEK: `TypeIcon`, `TreeRow`, `IconButton`. No `Base`, `Generic`, `Enhanced`, `Wrapper`, `Custom`, `New`, `V2`, `Container`, `Component`; no abbreviations.
- File in kebab-case equals the component (`tree-row.tsx` exports `TreeRow`); one component per file; its story beside it (`tree-row.stories.tsx`).
- Register ID is dotted: `lif.<level>.<kebab-name>` (ADR-0009).

## Levels and placement

- Level definitions (Atom, Molecule, Organism, Page) are in the register `src/design/components.mdx`.
- Folders follow the domain, not the level. `src/components/ui/` holds parts without lif knowledge (plain-value props: `IconButton`, `ProgressBar`, `IdText`, FEK `surface`, `drawer`). `src/components/<domain>/` holds parts that know items or the workflow (`item/`, `tree/`, `find/`).
- Imports go down only: an atom imports no molecule, a molecule no organism (no check yet).
- Status, type and priority names come from `useWorkflow()`, never as literals (`pnpm lint`).
- A new view gets a story in the area `Pages` on sample data (`src/testing/fake-client.ts`). It follows a convention or adds one.

## Stories and MDX

- Title = level/Name (`Atoms/TypeIcon`). Areas are the `storySort` list in `.storybook/preview.tsx`; `pnpm test` rejects any other title start. `Lab/<topic>` holds open owner choices. `DESIGN.md` and `PRODUCT.md` stay in the repository root.
- Variants are args with radio or select controls, not extra stories. A variant gets its own story only when it carries a play test (`Coarse`: height >= 44 px). Exports: `Ready` first, then the states the part can take (`Empty`, `Error`, `Loading`, `Disabled`), plus one full-set story where an item asks for it (`AllTypes`).
- Component docs: `tags: ['autodocs']` and the JSDoc of the props. MDX only for conventions, the register and Lab guides.
- Conventions are MDX pages in `src/design/conventions/` (area `Conventions`). Each has the sections Purpose, Scope, Behaviour, Exceptions, Proof, Components; the proof is an e2e spec and an embedded story. Link a new page from `DESIGN.md`.
- Sample data only from `src/testing/`. Every story passes axe (error level) in light and dark.
- A Lab page holds no value: it sets `data-*` attributes whose values live in a Storybook-only token file (`src/styles/lab.css`, imported from `.storybook/storybook.css`). When the owner picks, the winner moves to the defaults in `src/styles/`, and the option, the Lab page and the file are deleted.

## Tokens

- Values only in `src/styles/`: `fek-theme.css` (FEK names, palette values), `ctp-tones.css` (workflow tones), `lif-theme.css` (lif roles, fonts, sizes, motion). A Lab page may add a Storybook-only `lab.css` while the owner chooses. Colour and token rules: `../DESIGN.md` Do's and Don'ts.
- Use semantic names (`bg-canvas`, `text-text-faint`, `h-(--control-height)`); `--ctp-*` only through `colorValue()`. No fixed control heights (`h-7`, `min-h-9`): `--control-height` gives 44 px under a coarse pointer.

## Checks

Scoped while working: `pnpm lint`, `pnpm vitest run --project unit <files>`, `pnpm vitest run --project stories-light --project stories-dark <dir>`. Gates: `pnpm lint`, `pnpm test` (it holds the design conformance test), `pnpm test:stories`. Before merge: `pnpm verify` runs all gates.
