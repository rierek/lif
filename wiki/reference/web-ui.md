---
title: "Web UI"
description: "Use Lif in the browser: Start, Items, saved views, search, keys, editing, bulk changes, Problems, Archive, Trash, settings and the phone."
---

The web UI is part of `lif-serve`. It reads and writes the same files as the CLI and the TUI. It handles items only: agent chat, workspaces and the terminal are not in the browser.

![The Items page with the List view and one item open in the panel beside it, in the dark scheme](../screenshots/web-ui.png)

## Open it

Run `lif-serve` in your project and open `http://localhost:8080`. Options, sign-in and security are on [Web server](../web-server/). For a phone or another computer, read [Remote access](../remote-access/).

The navigation has five places: **Start**, **Items**, **Archive**, **Problems** and **Trash**. Below them stand your saved views.

Changes made by the CLI, the TUI, an editor or an agent appear without a reload. **Live** at the top right says that the page is up to date. While the connection is away, you can read but not write.

## Start

Start is the home page. It shows:

- **In progress**, with containers below the work.
- **Blocked**, and what each item waits for.
- **Ready to start**, in the order of `lif next`.
- **Changed since** your last visit. A new visit begins after 30 minutes away.

Press a row to open the item. To make a saved view your home page, see [Saved views](#saved-views).

## Items

**Items** shows the same items in several views. Choose the view with the button beside **Ready**. Search, filters, scope and the open item stay when you switch.

| View | What it is for | Address |
|---|---|---|
| **List** | A table with one section per status. | `/items` |
| **Roadmap** | Milestones and their work as a tree, with progress. | `/items?view=roadmap` |
| **Board** | One column per status. | `/items?view=board` |
| **Waves** | The children of one item in the order their dependencies allow. | `/items?view=waves&scope=<id>` |

**Waves** appears in the button only while the list shows the items of one item.

- **Find.** Use search, **Filter** (status, type, priority, tags, blocked, blocking, scope) and **Sort**. **Clear all** removes the search and every filter.
- **Ready** shows only the work that can start now, by the rule of `lif list --ready`.
- **Columns.** In List and Board, the view button chooses the columns. The menu of a column head moves it left or right.
- **Order.** Open the item and use **Move** in its `⋯` menu to change its place among its siblings. **Move to parent…** in the same menu puts it under another item.

**Roadmap.** Unfold a line to see its work. The view button offers **Hide done**, **Fold completed runs**, **Progress**, **Expand all** and **Collapse all**.

**Board.** Drag a card to another column to change its status, or press `Shift` with `←` or `→`. A drop on the completed or scrapped column asks first. **Group** splits the board into lanes. **Show containers** in the view button makes milestones and epics cards too.

**Waves.** Choose **Show waves** in the menu of an item that has children, or press `W`. An arrow points from the blocker to the item that waits. To draw one, press `b` on the blocker, then `b` or click on the waiting item. To remove one, select the arrow and press `Delete`. On a phone Waves is a list; change **Blocked by** and **Blocking** in the item form.

## Saved views

A saved view keeps a search, filters, sort and view under a name. A new project has **Ready**, the status views **In progress** and **To review** when the project has those statuses, and **Roadmap**.

- **Save one:** filter the list, press the page title, choose **Save as new view…**.
- **Change one:** the title shows that the list differs. Press the title and choose **Save** or **Discard changes**.
- **Manage:** the three dots of a view offer **Rename**, **Move up**, **Move down**, **Set as home page** and **Delete**.
- **Open by number:** press `1` to `9`.

Views are stored in `views.yml` in the store directory. Commit it to share them.

## Search and command palette

Press `Ctrl K` (`⌘K` on a Mac) or `:`, or type in the box at the top. The palette finds items, saved views and actions. An action acts on the open item, on the row with the focus, or on the checked rows.

Type `add: Fix login` or `add:bug Fix login` to start a new item with that title and type.

The search of a list (`/`) looks in titles, IDs and descriptions. You can also search tags and extra fields; choose the places in the search field. The text follows the [search syntax](../search-syntax/).

## Open and edit an item

A press on a row opens the item in a panel beside the list. A link to a parent, child or blocker opens another panel on top. `Esc`, **Back** or the close button closes the newest one. `Ctrl` or `⌘` with a click opens the link in a new tab.

- **Edit:** press the pencil or `e`. **Save** writes the form. `Ctrl S` (`⌘S`) saves and keeps the form open.
- **Description:** type `[[` to link an item and `/` to insert a block. In the read view you can tick task boxes directly.
- **Extra keys:** the form sets, adds (**Add key**) and removes your own front matter keys. Lists and maps are read-only.
- **Complete** asks for an optional summary and commit. **Scrap** asks for a reason.
- **New item:** press **New item** or `n`. `c` makes a child of the open item. **Create another** keeps the form open. **More** sets the ID prefix.
- **Copy:** the menu of an item copies it for an agent or a chat, as the TUI does with `y`.

If a file changed on disk while you edit, the form says so. You choose **Reload**, **Show differences** or **Keep mine**. Lif writes nothing over a change that you have not seen. Pictures and media from other hosts load only after you click them.

The menu of a row (`⋯`, right click or `Shift F10`) holds most of these actions.

## Change several items at once

In **List**, check rows, then use the bar above the table: **Status**, **Type**, **Priority**, **Tags**, **Parent**, **Blocked by**, **Blocking** or **Archive**. Press **Undo** to take a change back. Complete, scrap and delete work on one item at a time. A phone has no check boxes.

## Problems

**Problems** lists what `lif check` finds, and the number beside the entry counts it. Each finding offers a way out, for example **Remove link**, **Remove tag**, **Set status…** or **Move to parent…**. Where the browser cannot fix a finding, copy its text or the file path. **Check again** runs the check again.

## Archive and Trash

**Archive** holds the finished items that you archived. Choose **Archive** in the menu of a finished item, or **Archive all** on a finished board column. **Unarchive** brings an item back.

**Delete** moves an item with its attachments to the trash. The dialog names the items that link to it, and **Undo** takes the delete back. **Trash** offers **Restore** and **Empty trash**. Only emptying the trash removes items for good.

## App settings and Devices

**App settings** (the gear at the foot of the navigation, or in the top bar on a phone) holds:

- **Theme:** **Light**, **Dark** or **System**. The choice is stored in this browser. `display.theme` does not change the web UI.
- **Coloured type icons.**
- **Single-key shortcuts.** Turn them off if single letters get in your way. `Ctrl K` still works.
- **Devices:** the signed-in browsers, **Pair a phone** and **Remove**. See [Phones and other devices](../remote-access/#phones-and-other-devices).
- **Keys and legend** (`?`): the keys, what the icons mean, and the licences of the software in the web UI.

## Keys

A capital letter means `Shift`. `?` shows this list in the app.

| Where | Keys |
|---|---|
| Everywhere | `Ctrl K` or `:` palette, `?` keys and legend, `/` search the list, `n` new item, `u` undo |
| Go to | `R` Start, `L` List, `M` Roadmap, `W` waves of an item, `1`–`9` saved view |
| Move | the arrow keys, or `i` `k` `j` `l` for up, down, left, right |
| On an item | `Enter` open, `e` edit, `s` status, `t` type, `p` priority, `a` parent, `g` tags, `c` new child of the open item, `Shift F10` menu |
| Copy | `y` then `y` item, `m` front matter, `t` front matter and outline, `i` ID and title, `u` address, `l` list with open children, `f` open children in full |
| List | `Space` check, `Shift Space` check a range, `Ctrl A` check all, `←` `→` fold a section, `Home` `End`, `Esc` |
| Roadmap | `←` `→` fold, `Enter` open, `PageUp` `PageDown` ten rows |
| Board | `Shift ←` `Shift →` move the card, `Enter` open or fold a lane |
| Waves | `o` waves of the card, `Backspace` waves of the parent, `b` draw, `[` `]` previous and next arrow, `Delete` remove, `f` fit, `c` critical path |
| Edit form | `Ctrl S` save and stay |
| Description | `[[` link, `/` insert, `Ctrl B` bold, `Ctrl I` italic, `Ctrl L` task line, `Ctrl Shift C` inline code, `Alt Shift C` code block, `Tab` `Shift Tab` indent a list line |
| Saved view | `F2` rename, `Alt ↑` `Alt ↓` move, `Delete` delete |

On a Mac, use `⌘` for `Ctrl`.

## Phone and Home Screen app

On a phone the five places are tabs at the bottom. An item opens as a sheet over the list. The **Views** button holds your saved views, the Board shows one column at a time, and changes need no drag: use the menu `⋯`.

To install the app on an iPhone, open lif in Safari, tap **Share**, then **Add to Home Screen**. The installed app may ask for a pairing code of its own. The app needs the server: there is no offline copy. Pair the phone first; see [Remote access](../remote-access/#phones-and-other-devices).

## Related pages

- [Web server](../web-server/)
- [Remote access](../remote-access/)
- [Upgrading](../../overview/upgrading/)
