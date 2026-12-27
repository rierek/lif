# frontend

The lif web UI: React 19, Vite, Tailwind 4, TanStack Router, urql, and thirteen FEK items (table below). The design idea and its rules are in `../DESIGN.md`.

- `pnpm dev` | `build` | `typecheck` | `lint` | `test` | `codegen`. `lint` fails on a root-absolute `/api` or `/assets` path in `src/` (the path gate), on a colour literal, a Tailwind palette class or a custom property declaration outside `src/styles/` (the colour gate; it also scans `../DESIGN.md`, a root `PRODUCT.md` and `.storybook/*.css`), and on a built-in status, type or priority name as a string literal (the name gate).
- `pnpm codegen` regenerates `src/graphql/generated.ts`, `writes/generated.ts`, `views/generated.ts` and `waves/generated.ts` from `../internal/graph/schema.graphqls` (the server has introspection off). Writes and the documents of on-demand views go into `src/graphql/writes/operations.graphql`; only lazy code imports their module (and `src/lib/mutator.ts`), so they stay out of the first load.
- Serve a build: `just build` embeds it into `lif-serve` (`scripts/build-embed.mjs`); `lif-serve --ui-dir frontend/dist` serves the folder without a Go build. lif-serve injects `<base href>` per request (`internal/web/embed.go`); `src/lib/paths.ts` derives the router basepath and the API URL from `document.baseURI`. The build uses `base: './'` and writes no Vite manifest (it would land in `dist/`, the served folder).
- `pnpm build` writes `dist/licences.txt`: name, version and licence text of every package whose code or files ship, linked from the help dialog (`scripts/licences.ts`). The build fails, and names the package, on a licence outside `ALLOWED` or a package without a licence text; a text read and checked by a person goes into `scripts/reviewed-licences.ts`.
- `pnpm test:e2e` (`node e2e/run.mjs --project=desk --project=phone`) builds the app and both binaries; each spec starts `lif-serve --ui-dir dist` behind a proxy that mounts it under `/lif` and strips the prefix. `lif.create` in `e2e/fixtures.ts` waits until `item(id)` returns the item.
- `pnpm test:webkit` (`node e2e/run.mjs --project=webkit`) runs `e2e/csp.spec.ts` (the Content-Security-Policy) and `e2e/signin.spec.ts` in WebKit; `pnpm exec playwright install webkit` once before.
- `pnpm test:timing` (`node e2e/run.mjs --project=perf --no-deps`) runs the specs tagged `@timing` (time and frame limits) alone, one at a time; `pnpm test:e2e` skips them. Two runs of either in one worktree do not clash: each has its own build folder, binaries, ports and Vite cache.
- `pnpm size` prints the first-load JS (gzip) and fails above 200 KB, and when a part that loads on demand is over its budget (`lazyBudgets` of `size-baseline.json`: the Waves canvas with React Flow, at most 100 KB).

## Storybook and the design docs

- `pnpm storybook` serves Storybook on port 6106. `pnpm build-storybook` builds it; `pnpm test:stories` runs every story in the browser, once per theme, with an axe check.
- The story areas, the register of planned components, the conventions and the checks are in [`AGENTS.md`](AGENTS.md). `pnpm test` includes `src/design/design.test.ts`, which enforces them; each failure names the file and the fix.

## FEK copies

The items below are copies of the frontend kit (FEK), taken at the FEK commit in the last column.

| FEK item            | Path here                                     | FEK commit |
| ------------------- | --------------------------------------------- | ---------- |
| `theme`             | `src/styles/fek-theme.css`                    | `67f6bee`  |
| `surface`           | `src/components/ui/surface.tsx`               | `67f6bee`  |
| `drawer`            | `src/components/ui/drawer.tsx`                | `250b1b9`  |
| `dialog`            | `src/components/dialog/`                      | `63c1748`  |
| `combobox`          | `src/components/combobox/`                    | `284d842`  |
| `markdown`          | `src/components/markdown/`                    | `284d842`  |
| `markdown-editor`   | `src/components/markdown-editor/`             | `284d842`  |
| `media`             | `src/components/media/`                       | `63c1748`  |
| `command-palette`   | `src/components/command-palette/`             | `51be2c2`  |
| `data-table`        | `src/components/data-table/`                  | `709a4f0`  |
| `data-view`         | `src/components/data-view/`                   | `67f6bee`  |
| `data-view-toolbar` | `src/components/data-view-toolbar/`           | `67f6bee`  |
| `theme-control`     | `src/components/theme-control/theme-store.ts` | `67f6bee`  |

`src/lib/utils.ts` is the kit's `lib/utils.ts`. The other entries in `src/components/` (the file `connection-indicator.tsx` and the folders `find`, `item-detail`, `item`, `items-table`, `shell`) are lif code. `src/components/ui/` holds the FEK `surface` and `drawer` beside the lif atoms (`Button`, `Icon`, `Text`, `StatusIndicator`, `ProgressBar`) molecules (`ToggleGroup`, `DropdownMenu`, `Badge`, `Chip`, `Alert`, `EmptyState`, `GroupLabel`, `SideSheet`) and layouts (`Stack`, `SplitView`).

Check drift, from this folder. `FEK` is the kit checkout. A line of output is a file that differs; the kit's stories, tests and docs are not copied, so skip `Only in` lines of the kit.

```sh
FEK=<kit checkout>/registry/fek
for i in command-palette dialog combobox markdown markdown-editor media data-table data-view data-view-toolbar theme-control; do
  diff -rqB "$FEK/$i" "src/components/$i" | grep -v "^Only in $FEK/$i:"
done
for i in surface drawer; do diff -B "$FEK/$i/$i.tsx" "src/components/ui/$i.tsx"; done
diff -B "$FEK/lib/utils.ts" src/lib/utils.ts
```

`data-view-toolbar` differs by design: the `cover` slot over the bar row (the bulk bar takes its place without moving the list), compact mode, `--control-height`, the texts that only the popups show in `POPOVER_LABELS` (they load with the popups), and the icon bar on the lif `Button` atom (`icon` prop; the search glyph is a `SearchIcon` component like `FilterIcon` and `SortIcon`); upstream proposal in beans-9q37. The Sort naming follows the FEK API of `f2c1764` (`feat/items-screen-polish`): the optional `defaultOrder` phrase and the labels `sortOrder`, `sortOrderSet`, `sortDefault`, `sortNote`; the name of the icon button (tooltip and accessible name) lists every sort key, where the kit names the first and counts them (beans-td3t). lif sets `sortDefault` ("default order") and, while a search is on, "relevance" and `sortNote`. Clear all and the row below the bar need a chip: with a search alone the row only holds the result line of a phone (beans-v82z). `sortable={false}` leaves out the Sort button for a view whose places the server sets (Waves, beans-hr5l); upstream proposal.

`data-table` has these lif-only edits; a re-vendor keeps them:

- `data-table-menus.tsx` takes its classes from the lif menu surface (`src/components/ui/menu-surface.ts`).
- `data-table-model.ts`: `Column.glyph` and `Column.flag`, which the lif filter menus read.
- `data-table.tsx`: `checkMixed`, the mixed state of a box that stands for several rows (the status headings of the items table); upstream proposal.
- `data-table.tsx` and `data-view-toolbar.tsx`: under a coarse pointer the button of a column head is 44 by 44 px and a chip's remove button has a 44 px hit area (beans-ph9f); upstream proposal.
- `data-table.tsx` and `data-table-menus.tsx`: the greyed "Then sort by this column" says why at the last key (beans-l3kh); upstream proposal.
- `command-palette.tsx`, `data-view-toolbar.tsx`: the palette field and the open search field show the 2 px focus ring (beans-lx4u); upstream proposal.
- `data-table.tsx`: the row actions button stays `size-8` under a coarse pointer. The FEK `pointer-coarse:size-11` does not fit the 40 px actions column and makes a phone list scroll sideways; upstream bug.
- `data-table.tsx`: a row actions button that shows on hover (`actionsOnHover`) also shows on the open row; upstream proposal.
- `data-table.tsx`: `MIN_REST` is 80, not 160, and the cells of a row that stands out (a group heading) do not cut their text, so the narrow list beside a drawer keeps the status and the row menu and a heading runs on into the empty cells; upstream proposal.
- `data-table.tsx`, checked rows (upstream proposals): a grid with boxes is `aria-multiselectable` and `aria-selected` marks the checked rows, the open row has `aria-current`; `checkInRange` keeps a Shift range off group boxes; the head box is mixed while a group box is; a hovered row with boxes is on `group`, a checked one on `inset`; the checkbox column is 44 px and each box a 44 px target under a coarse pointer.
- `data-table.tsx`: `presorted`, rows the host sorted by `view.sort` (the head shows the sort, the table keeps the order); checked items of the list are copied in that order (beans-ru8z); upstream proposal.
- `data-table.tsx`: `rowLabel`, the accessible name of a row that says more than its cells (a status heading says its count and fold state, beans-dz5r); upstream proposal.
- `data-table-menus.tsx`: a menu is at most 24rem and the room beside it wide, and a long word breaks: a row menu names its item (`beans-anfv`); upstream proposal.
- `data-table.tsx`: the rows also move with the twins of the arrows (`arrowKey` of `src/lib/single-keys.ts`, beans-zdrg).
- `command-palette.tsx` and `data-table-menus.tsx`: a printed key carries `data-single-key`, so it goes with the switch "Single-key shortcuts" off; the palette row then names no `aria-keyshortcuts` (beans-zdrg).
- `command-palette/shortcut-register.ts`: `letterOf` is exported, so the movement twins read a layout without Latin letters the same way (beans-zdrg).
- `data-view.tsx`: with `presorted` the view keeps a sort key that is no column of the table, so a header adds to it instead of replacing it (beans-l3kh); upstream proposal.
- `data-table-model.ts` and `data-table-menus.tsx`: a row action may hold a submenu (`items`), print its keys (`keys`) and start a group after a separator (`separated`); the item menu's "Copy" uses both (beans-ru8z); upstream proposal.
- `menu-trigger.ts`, `data-table-menus.tsx` and `data-table.tsx`: the context menu (beans-zdrg). The row actions button carries `data-row-menu`; `src/lib/menu-at.ts` presses it and says where the menu opens (`at`). `MenuPopup` then stands at the pointer, draws a head line (`heading`, `menuHeading` of the table) and takes `finalFocus`; on a coarse pointer it has a backdrop above a drawer.
- `data-table.tsx`: the menu code of a row also waits for `placeMenuParts` (`src/lib/menu-at.ts`), so that the form or dialog an entry opens is in place at its first pick and takes the typed keys (beans-zdrg).
- `data-table-menus.tsx`: a popup opened by a key takes the focus as it is drawn, and marks its first entry afterwards only while nobody is on an entry, in a submenu too (beans-zdrg); upstream proposal.
- `data-view-toolbar.tsx`: a search field that has the focus stays open when its text goes (beans-zdrg); upstream proposal.

`data-table/menu-trigger.ts` and `data-view-toolbar/lazy-popup.ts` report a menu that cannot be loaded (`reportLoadFailed`), where the kit only closes it; upstream proposal.

`combobox` has two lif-only props: `popupAnchor`, the element the list opens below, so a panel's last row stays in reach, and `defaultOpen`, for a box opened by a button ("Add key").

`markdown.tsx` has a lif-only prop, `headingsUnder`: the headings of a body nest below the heading of the drawer or dialog, with no level skipped; `data-level` keeps the look of the source level (beans-24oy); upstream proposal.

`data-view`: the state has `ready` (URL `ready=1`, only rows that are ready to work on) in place of the kit's `blocked` and `blocking`.

`data-view`, `data-view-toolbar`, `data-table` (beans-6j62): the state has `searchIn`, the places a search looks in (URL `in=title|body|meta`, only with `q`); the toolbar takes `searchEnd` (content at the end of the open field) and the label `searchPlaceholder`, and gives the open field a row of its own on a narrow bar; the table takes `columnActions` for entries of a column menu, and `MenuPopup` a `finalFocus`.

The toolbar's popup texts (`POPOVER_LABELS`) sit in `data-view-toolbar-popovers.tsx`, not in the default labels of the entry file, so they stay out of the first load.

`markdown-editor`: `shadcn add` drops the opening doc comment of a file without imports, so the drift loop reports `markdown-echo.ts`, `markdown-table.ts` and `markdown-templates.ts`; `shadcn add --dry-run` calls every file identical.

`theme-control`: lif keeps only `theme-store.ts`; the lif `AppSettingsMenu` (a theme radio group in a DropdownMenu) replaces the kit's `ThemeControl`, so the drift loop reports nothing for the missing `theme-control.tsx` (an `Only in` line of the kit). Upstream proposal: ThemeControl as a menu radio group.

lif changes for a phone (beans-han7): `dialog` and `drawer` load `src/lib/keyboard-inset.ts` and keep their content above the on-screen keyboard (`--keyboard-inset`), a `dialog` and the filter sheet also below what the browser panned off the top (`--keyboard-pan`); a centred `dialog` keeps clear of the safe areas, as do `command-palette` under 640 px and the popovers of `data-view-toolbar`, which under a coarse pointer also focus the popup and not its search field; the rows of `combobox` and of the `markdown-editor` Insert menu are 44 px high under a coarse pointer; the lists of `markdown-editor` (slash, `[[`) stay above the on-screen keyboard, and Enter picks no entry that is out of sight; a `dialog` too low for its head and foot scrolls as a whole; the sheet of `data-view-toolbar` keeps above the keyboard; `markdown` sets "Copy code" on the top edge of a code block, so it covers no code; `theme-store` sets which `theme-color` tag of the page matches; `drawer` also loads `src/lib/tap-slop.ts` (its panel, `data-tap-slop`, does not see a finger's jitter, so iOS Safari sends the click of a tap), keeps below what was panned off, and in a short window under the keyboard (`data-keyboard-short` on `<html>`) takes the whole height and lets its end scroll past the accessory bar; `dialog` has a `status` line at the left of its foot. Upstream proposals.

`theme` is the FEK file unchanged: `diff -B "$FEK/theme/theme.css" src/styles/fek-theme.css` shows nothing. The lif additions (roles, fonts, sizes, motion, radius) live in `src/styles/lif-theme.css`.

Add a FEK item: `cd <FEK>/public/r && mise exec -- npx shadcn@latest add ./<item>.json --cwd <absolute project dir> -o -y` (theme first; local registry dependencies resolve against the directory the command runs in, so run it from `public/r`; do not use `mise exec -C`). `-o` is needed because `src/lib/utils.ts` exists; a non-TTY run stops at that overwrite prompt, exits 0 and writes only some files. Do not run `shadcn init`: it adds a `button.tsx` and a `cn` package that the skeleton does not use.
