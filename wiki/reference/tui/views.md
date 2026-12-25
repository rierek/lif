---
title: "Views"
description: "Roadmap tree, flat, ready and detail views of the TUI."
---

Screenshots from a test repository of 34 items. Key names: [Key bindings](../key-bindings/).

## Overview of the views

There are five views. The item detail is a pane inside Roadmap and Ready; which panes show is a layout, not a view.

![The roadmap as it opens](../../screenshots/tui-roadmap.png)

The in-app help (`?`) has a Views section with one line per view and layout and the keys that reach it. This page is the long form. In the help, `/` searches the lines.

| View | Purpose | How to reach it |
|---|---|---|
| Roadmap, tree | The roadmap: milestones, epics, features, tasks. | Default after start; `M` |
| Roadmap, flat | All items in one list. | `L` |
| Ready | Items `lif list --ready` lists, flat. | `R` |
| Waves | The children of one item as cards in columns that follow `blocked_by`. | `W` on the focused item; command palette `K`, entry `view: waves (graph)`. |
| Lobby | Repository picker. | `P` |
| Tag management | Tag definitions. | Command palette `K`, entry `view: tags`. |
| Detail pane | Fields, relations, body of the selected item. Not shown at start. | `v` / `shift+v` change the [layout](#layouts). |

The header reads `> <repo>: <View>`. The focused pane is marked by color only. Hidden by default in tree, flat and ready: `completed` and `scrapped` items. The filter field `Archive` shows them.

An empty list says why: it is loading, the store has no items, no item is open or ready, or the filter hides all items. It also names the next key: create an item, show all items (from Ready), or clear the filter (`X` for the filter fields, `esc` while a search is active).

## Tree view

- The tree is the roadmap (`lif roadmap`). At start only the milestones and the roots `Unscheduled` and `Not on roadmap` show, all collapsed. Every level is sorted like `lif roadmap`.
- `Unscheduled` holds epics, features and items without a milestone. `Not on roadmap` holds every item the roadmap places nowhere: types with `roadmap: false`, items whose parent does not exist, and members of a parent cycle. An item whose parent is also there nests under it; cycle members stay flat. Both roots come last. An open milestone or epic shows on the roadmap even without children; a finished one without children shows only with archived items visible.
- The tree pane width is the larger of one third of the screen and `layout.tree_width` (default 36, 24 to 60). At 140 columns it is 46.
- In the layouts Roadmap and Roadmap + filter the tree renders like `lif roadmap`: the same type and status words, wrapped titles, ID on the right, tree lines and colors, at the width of the pane. An item can use several lines; the cursor bar marks all of them, a click on any line selects the item, and scrolling keeps the whole item visible. `▾` and `▸` in the first cell of the line, followed by a gap, left of the tree lines and the type word, show an open and a collapsed node (two cells wider than `lif roadmap`, which has no markers). Only expanded nodes show. The columns are measured over every node, open or not, so opening or closing a node does not move them (`lif roadmap` measures only the rows it prints). Beside the detail pane (layout Roadmap + filter + details) the rows stay compact: one glyph row per item.
- Tree and flat lists have no column header.
- Sorting and menus use the status, type and priority lists of `.lif.yml` in configured order. Values the config does not name sort last. An item without a priority counts as `normal`.
- Children of one item, as in the detail relations, stand in the order of `lif list`: status, manual order (`lif order`), priority, type, title. Lists across parents (flat, Ready, the pickers) leave the manual order out, because it compares only siblings.

Closed at start, opened with `zR`:

![The roadmap with every milestone, epic and task open](../../screenshots/tui-roadmap-expanded.png)

Moving through the roadmap: `l` opens, `zo` opens a node with its children, `]` and `[` jump between siblings, `zc` closes, `zR` and `zM` open and close everything.

![Roadmap navigation: open, jump between siblings, close, open all, close all](../../assets/tui-roadmap-navigation.gif)

## Flat view

`L` shows the flat list; `M` returns to the Roadmap (nested), and so does `esc` once no search or filter is active. The flat list helps when you search across all items and the hierarchy does not matter. Search and filters apply the same way. Rows look like the roadmap rows without tree lines: type word, title, status word, priority, ID. Beside the detail pane they stay compact (one glyph row per item).

![The flat list of all items](../../screenshots/tui-flat.png)

## Ready view

`R` opens it; `esc` clears an active search or filter and then returns to the Roadmap (`M` returns at once). It shows the items `lif list --ready` lists (not blocked, no container types, not `in-progress` or `draft`, not archived, no archived ancestor), flat, in the same rows as the flat view: type word, title, status word, priority, ID; compact beside the detail pane. `v` and `shift+v` cycle the same [layouts](#layouts) as in Roadmap. `S` cycles the sort: `status`, `priority`, `created`, `updated`, then `status` again. `created` and `updated` sort newest first. Timestamps have one-second resolution. `S` is not in the footer; it appears in the `?` help and as the suffix `· sort <mode>` on the search line.

![The Ready view: items that can be started now](../../screenshots/tui-ready.png)

Switching between the views with `L`, `R` and `M`:

![Roadmap, flat list and Ready one after the other](../../assets/tui-views.gif)

## Waves view

`W` on the focused item of the Roadmap, the flat list or Ready opens the Waves view with that item as root. The command palette lists the same action as `view: waves (graph)`. The view shows the direct children of the root (`scrapped` ones are hidden) as fixed-size cards. A card stands in the column after its last blocker; lines with an arrow `▶` connect blocker and waiter. Cards without edges and without `order` stand in a loose column at the left. The view has no filter. The view reads items only; the single write is a second `b` (see below).

| Key | Action |
|---|---|
| `i` `k` `j` `l`, arrows | Move the focus: up and down inside the column, left and right to the card of the next column at the nearest row. `[` and `]` do nothing. |
| `Enter` | Detail panel of the focus item; `esc` returns to the board. |
| `o` | Go into the focus card: it becomes the root. Needs visible children. |
| `Backspace` | Root becomes its parent; the former root has the focus. |
| `Tab` | Level picker, a popup over the board: the root and its siblings that have visible children. `↑`/`↓` move, `enter` opens, `esc` closes; it takes every other key, `?` and `q` included, and the footer lists only its keys. |
| `b` | Edge mode. First `b` marks the focus card (teal frame) as blocker. Second `b` on another card writes "this card waits on the mark" into its `blocked_by`, or removes it when it is there. `b` on the mark or `esc` cancels. Cards that would form a cycle are dimmed and refuse the key. |
| `c` | Show or hide the critical path (shown when the view opens). |
| `?` | Help, as in every view. |
| `esc` | Cancels edge mode; without a mark, back to the view the Waves view was opened from. |

The footer shows `column n/m` for the focus column and `n redundant` when the focus card has redundant `blocked_by` edges (not drawn). `?`, `K`/`:` and `q` keep their global meaning. The mouse is ignored. After every reload the board is rebuilt; root and focus stay, a vanished root returns to the origin view.

## Layouts

`v` and `shift+v` cycle the layout of Roadmap (tree and flat) and Ready. `v` goes forward, `shift+v` backward, both wrap. In Ready the Ready list takes the place of the roadmap. The order is:

| Layout | Shows |
|---|---|
| Roadmap | The list at full width. No filter bar, no detail pane. This is the start layout. |
| Roadmap + filter | The filter bar (Type, Status, Priority, Tags, Archive) above the list. |
| Roadmap + filter + details | The filter bar above the list, the detail pane on the right. |
| Details | The detail of the selected item at full width. No filter bar. |

When a layout change leaves the focused region out, focus moves to the list, or to the detail in layout Details. `tab` and `shift+tab` never change the layout.

A small terminal keeps its rows for the list:

- Below 20 rows the footer is cut to one line; `?` still lists every key. The `watch unavailable` notice moves to the start of that line. A list title takes one line. The search box of the roadmap and the flat list is one line. The repository picker drops its logo. The Waves view shows its path as one line and the board without a border.
- Below 15 rows or below 46 columns the filter bar is hidden while it has no focus; `f` or `tab` shows it. Below 15 rows the focused bar is one line, `▸` marks the focused field, and it takes the place of the search line. Below 46 columns the bar shows only the focused field.
- While the bar is hidden, the search line starts with the number of filtered fields and `archive shown` when Archive is set to shown, then the active filters.

## Focus ring

`tab` moves focus to the next target, `shift+tab` to the previous one. Both wrap at the ends and never change the layout. Each layout has its own ring:

| Layout | Targets, in order |
|---|---|
| Roadmap | None. `tab` and `shift+tab` do nothing, and the footer does not list them. |
| Roadmap + filter | The list, then the five filter fields. |
| Roadmap + filter + details | The list, the five filter fields, then every detail box (Title to History), one target each. |
| Details | The detail boxes only. |

When focus moves to a detail box, the box cursor moves there and the detail scrolls to keep it visible. `enter` still opens the box. Ready uses the same layouts and rings.

Layout Roadmap + filter + details (`v`): filter bar on top, roadmap left, detail right.

![The roadmap with filter bar and detail pane](../../screenshots/tui-roadmap-detail.png)

## Detail view

The detail is a box form. The boxes are, from top: `Title · <id>`, `Status (s)`, `Type (t)`, `Priority (p)`, `Parent (a)`, `Tags (g)`, `Body (e)`, `Relations (b)`, `History`. The letter is the key that edits the box.

- While the detail has focus, `↑`/`↓` step through the boxes. `esc` returns to the list (not in layout Details, which has no list). `tab` and `shift+tab` move between the boxes too (see Focus ring).
- `enter` on a box opens its menu, picker or the editor.

![The detail at full width](../../screenshots/tui-detail.png)

## Moving around

- Movement uses the `i/j/k/l` diamond (`i` up, `k` down, `j` left, `l` right) and the arrow keys, not vim keys.
- In the roadmap, `[` and `]` jump to the previous or next item of the same level under the same parent (epic to epic, milestone to milestone), skipping open children; the cursor stays at the first or last one. `zo`/`zc` open or close the cursor item with all its children, `zR`/`zM` open or close every item (`zM` returns to the start state: only milestones and the roots show). These keys do nothing in the flat list and in Ready.
- When the last footer line has room, the roadmap footer shows these keys at its right edge (`[ ]`, `zo zc`, `zR zM`). The block is not shown in the flat list, in Ready, or while a menu or overlay is open.
- `enter` opens, `esc` goes back. `ctrl+r` reloads. `K` opens the command palette.
- The TUI watches the store: a change from another process appears without a key press.
- Mouse: always on. The wheel moves the cursor in the roadmap (tree and flat) and in Ready, and scrolls the detail body; it does nothing in Waves, the repository picker, tag management, or while a menu, dialog, form, search input or help is open. A left click selects a row; a second click within 500 ms expands or collapses an item with children. Clicking a detail box opens its editor or picker. A click on a filter field focuses it and opens its value menu; in the open menu a click on a value toggles it and a click outside closes the menu. The mouse is ignored in forms, other overlays, the lobby and tag management. Without a detail pane, a click does not reach the former detail area.

## Search and filters

![Search for "Login": the hits and the path to them stay, the rest is gone](../../screenshots/tui-roadmap-search.png)

![The filter menu with the Type values](../../screenshots/tui-filter-menu.png)

- `/` starts the search in tree, flat and ready. Each keystroke can trigger a search.
- In the roadmap an active search opens every ancestor of a hit without changing the open and closed state you set; clearing the search brings that state back. Ancestors without a hit of their own are shown muted. The cursor, `[` and `]`, and the mouse only land on hits. `zo`, `zc`, `zR`, `zM` and `←` `→` change the saved state and show their effect once the search is cleared.
- Text of three or more bytes also goes to the same full-text search as `lif list --search`, so [search syntax](../../search-syntax/) applies, including its limits (no `AND`/`OR`/`NOT`). The result is always the union with a local substring match on title and ID: `team` finds `Teams und Rechte`, `Bei*` finds `Beispiel-Plugin` (`*` any run, `?` one character, case-insensitive). An ID substring always matches.
- A search for an item ID (the full ID such as `SPF-8urk`, or the part after the dash such as `8urk` when only one item has it, any case) is a lookup and skips the full-text search. The roadmap shows the item, its parent, its children and the items it blocks or is blocked by; the cursor lands on the item.
- The flat list (`L`) sorts the hits of a text search into sections, in this order: `Item`, `Parent`, `Children`, `Relations` (these four only for an ID lookup), then `Title / ID` (substring in title or ID), `Body` (substring in the body) and `Full text` (other full-text hits). Each hit shows once, in the first section that fits; inside a section the usual order applies, and the cursor starts on the first hit. A search for `SPF-8urk` shows its parent under `Parent` and the items that mention it under `Body`. Facet prefixes alone (`st:todo`) leave the list ungrouped.
- The TUI splits off its own prefixes before the search: `st:`, `ty:`, `pr:`, `tag:` followed by a value become facet filters (status, type, priority, tag). `tag:auth` in the TUI is a facet, not a search field.
- A bad query shows an error toast, with the error text of the search, for example a syntax error. Incomplete queries such as `title:` flash this while you type.
- The filter bar fields (Type, Status, Priority, Tags, Archive) are focus targets. `f` jumps to the Type field; from layout Roadmap or Details it first switches to layout Roadmap + filter. `←`/`→` (or `j`/`l`) or `tab`/`shift+tab` move between the fields, `enter`, `space` or `↓` open the value menu of the focused field. In the menu `space`, `x` or `enter` toggles a value and the list filters at once; `esc` closes the menu, a second `esc` returns to the list. `X` clears Type, Status, Priority and Tags and keeps the layout. Archive is a view switch, not a facet: `X` leaves it as set. A long Tags list scrolls inside the menu. Facets combine with AND across fields and OR within one.
- The item pickers (`a` and `b`) have chips: `ctrl+t` type, `ctrl+n` status, `ctrl+p` priority, `ctrl+g` tags. They exist only in those two pickers.
