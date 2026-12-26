---
name: lif web UI
description: Design of the lif web UI in frontend-next. It holds the design idea, the guiding rules, the decided palette, type, density and motion, and the way to the tokens, conventions and examples.
---

<!-- Token values of this repository live only in frontend-next/src/styles/. A later `document` run must not add token keys to this frontmatter while the conformance test (frontend-next/src/design/design.test.ts) guards it. Change the test and this note together. -->

# Design System: lif web UI

## Overview

The web UI is as deliberately designed and crafted as the TUI and the CLI of lif. It is terminal-like without excess: angular, with hard edges, and with strong, purposeful motion.

Guiding values: visual salience (the relevant stands out), progressive disclosure, clear interaction paradigms, expected behaviour, and support with complexity.

Two pillars carry the design:

- **Entry and re-entry into the work.** The UI shows where the work stands, what happened and what comes next.
- **Easy planning and shaping.** Flows are visible. The UI offers only what the rules of the store allow. An error states the cause and offers the fix.

**The Salience Rule.** What is relevant stands out and the rest steps back; nothing competes for attention without a reason.

**The Disclosure Rule.** Show the least that serves the task and open the rest on request. A list never forces a switch to the full view: details open beside the list.

**The Allowed-Only Rule.** Offer only what the rules of the store allow. A parent picker lists only eligible items. An error names its cause and offers the fix in place.

**The Two Ways Rule.** Every action has a keyboard way and a touch way.

**The Phone Width Rule.** Every view works at phone width from the first build.

## Colors

The FEK blue palette (`fek-theme.css`) in a light and a dark theme, decided by owner pick on 2026-12-19. Workflow tones are Catppuccin (`ctp-tones.css`); drawn as glyphs or icons on a light surface they are darkened to keep 3:1. Text that recedes uses `text-dim` and `text-faint`, never opacity. Red marks errors. The word mark `lif` is Catppuccin Mauve (`--brand-mark`, as in the README banner), the one place the brand colour is not blue.

## Typography

Geist Variable for text, the system monospace for code, decided by owner pick on 2026-12-19. Sizes come from the Tailwind text scale.

## Layout

Details open beside the list where the table keeps at least 22 rem, else as an overlay (a phone, a narrow tablet); Roadmap and Waves dock from tablet width. An item opened from the details opens as a further drawer: older steps fold to spines beside the list, the expanded view shows the path above the title, and a phone shows a bottom sheet with the older steps above it (owner picks of 2026-12-21, `Conventions/Open an item from a list`). Density is compact on a fine pointer, decided by owner pick on 2026-12-19: controls and rows take the compact sizes of `--control-height` and `--row-height`. Under a coarse pointer they are 44 px.

Dialogs: the main action is the one filled Button (`appearance="primary"`, the brand colour); a destructive action uses the danger style (framed in the danger colour), Cancel is quiet and has the focus first. A result the person can take back (a delete) shows as a small message in the bottom corner for a few seconds with Undo; it does not move the page. The Trash is a place of its own in the navigation (owner picks of 2026-12-21, `Drafts/ItemDialogs` and `Drafts/Trash`, beans-o0w9).

Editing an item: the drawer head is read only except a one-click status menu that saves at once. A pencil in the head, or Edit first in the row menu, opens one form in the drawer; beside the list it takes the whole width and gives it back when it closes, unless the person chose a width meanwhile. Wide, title and description stand left and the other fields right; else one column. Wide, the description fills the height above the foot and the fields scroll by themselves. The description is the Markdown editor, which loads when the form opens; until then and when it does not load, a plain text area holds the text. Escape in it never closes the form. Save writes every change as one write and closes, Mod+S writes and stays; a line at the foot says how the form stands. A form with changes asks "Discard changes?" before it closes or the person leaves the item. A conflict shows a banner at the top of the form (owner pick D, `Drafts/DrawerEdit`, beans-o0w9; width, `Drafts/EditForm`, beans-rx6c).

## Motion

Standard Tailwind transitions, decided by owner pick on 2026-12-19, with the exponential ease-out curve and the hover and open durations as tokens (`lif-theme.css`). Reduced motion turns animation and transition off.

## Elevation & Depth

Flat ground: the page surface draws no shadow, decided by owner pick on 2026-12-19. Depth comes from the surface ladder of `fek-theme.css` (canvas, shell, group, tile, inset), each step a tone that nests in the one before, and from hairline borders. Only the overlays float above the ladder: a popover or menu on the `shell` step with a hairline border and a small shadow, the side sheet on `drawer`, a dialog on `modal` over the `scrim` that dims the page behind it. No shadow token of its own; the z-index steps come from the Tailwind scale. Storybook `Foundations/Elevation & Z-Index` shows the ladder, the overlays and the steps.

## Shapes

Angular, with hard edges.

Exception: the tags of an item are round pills (Badge `appearance="pill"`, TagList under the title in the item drawer). A tag is a free word a person gave the item, not a state or a control, so it may look softer (owner decision 2026-12-19, draft D1, plan sec. 20.5.1, beans-d3tb).

## Do's and Don'ts

### Do:

- **Do** take a shared part from the frontend kit (FEK) before an own build.
- **Do** keep every colour and every token in `frontend-next/src/styles/`. `pnpm lint` fails on a colour literal, a Tailwind palette class or a custom property declaration in `frontend-next/src/` outside `styles/`, in this file, in a root `PRODUCT.md` and in `frontend-next/.storybook/*.css`.

### Don't:

- **Don't** state a design value in a document that a token already holds. Link the token instead.

## Where things live

- [`PRODUCT.md`](PRODUCT.md): users, purpose, constraints, brand commitments and tone, confirmed by the owner.
- Tokens: [`frontend-next/src/styles/`](frontend-next/src/styles/), rendered on the Storybook Foundations pages (`Foundations/Overview`, Colors, Typography, Spacing & Radius, Elevation & Z-Index, Iconography, Motion, Accessibility). `lif-theme.css` holds the lif roles, fonts, sizes and motion.
- Conventions: [`frontend-next/src/design/conventions/`](frontend-next/src/design/conventions/), Storybook area `Conventions`.
- Component register: [`frontend-next/src/design/register.mdx`](frontend-next/src/design/register.mdx), Storybook `Register`. It holds the planned names, the levels and their ranks; the agent rules are in [`frontend-next/AGENTS.md`](frontend-next/AGENTS.md).
- Component examples: Storybook areas `Layouts`, `Atoms`, `Molecules` and `Organisms`, one story file per component beside its source. The first part of the story title is the level.
- Component names: the names of the UI catalogue linked in [`frontend-next/AGENTS.md`](frontend-next/AGENTS.md), as the register lists them. Maintainers find the owner's words as aliases in the project glossary of the workspace `okf/` folder.
- Owner choices: Storybook area `Lab`.
- Page examples: Storybook area `Pages`, on sample data.
- Component sources: the FEK copies in [`frontend-next/README.md`](frontend-next/README.md), with the drift check.
- Start Storybook: `cd frontend-next && mise exec -- pnpm storybook`.

## Conventions

- [Act on an item](frontend-next/src/design/conventions/act-on-an-item.mdx): the one item menu through ⋯, right click and keys, the menu of the checked rows and where the browser's menu stays.
- [Open an item from a list](frontend-next/src/design/conventions/open-item-from-list.mdx): how the item list opens, switches and closes the preview.
- [Open and save a view](frontend-next/src/design/conventions/open-and-save-view.mdx): saved views as places and titles: opening, saving, managing and what stays when something changes elsewhere.
- [Toolbar](frontend-next/src/design/conventions/toolbar.mdx): one compact toolbar on every list page, its fixed control order, the view settings cog and the one reset.
- [Copy an item](frontend-next/src/design/conventions/copy-item.mdx): the formats of the TUI yank in the menu, the palette and the `y` chord.
- [Draw a dependency](frontend-next/src/design/conventions/draw-dependency.mdx): blocker first, waiting item second, by key, click, tap or drag; refusals, Undo and the touch targets.
- [Move a card](frontend-next/src/design/conventions/move-a-card.mdx): drag, keys and menu on the Board, where a card may go, Undo and archive.
