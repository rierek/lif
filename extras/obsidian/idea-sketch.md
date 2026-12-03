# Idea sketch · Lif in Obsidian

**Goal.** In Obsidian, I open the project roadmap, expand a milestone, and jump from an epic to its task. There I read the description, status, and priority. When an agent changes the item with Lif, I see the same change after a refresh. I can review my own contribution in Obsidian as a Git diff, commit it, and push it to GitHub.

**Spike.** For the trial, create a TaskNotes fork in the Lif development workspace and use its existing views as a starting point. In the same desktop vault, try three things: an interactive roadmap as a project structure plan, a Kanban board for status changes, and a context workspace for navigation around the open item. All views access the same canonical Liffs. Changes made through the plugin go through Lif, with its project configuration and gates. The vault layout is part of the trial.

## Spike · Steps and decision

1. **Set up the test environment.** Set up the TaskNotes fork in the existing Lif workspace. Record the upstream version used. Keep the MIT copyright and license notice. Use a small separate test copy with its own Lif configuration and real parent relations: milestone → epic → package → task, two siblings to compare ordering, one dependency, and one item outside the roadmap. A flat review property and a nested extra field test whether the file content is preserved. Use the shared production store for orientation only. [TaskNotes source code and license](https://github.com/callumalpass/tasknotes/blob/main/LICENSE)
2. **Try vault layouts.** Open the workspace or project checkout as a vault. Check whether the Liffs can be reliably isolated from neighboring OKF bundles, notes, and other content. As a fallback, open a separate folder in the workspace as the vault, ignored locally by Git. Put the vault settings and the plugin test build there, and make the canonical Liffs reachable through a visible folder link. In both layouts, check: file detection in Bases, the correct project configuration even with an external store, navigation by Lif ID, visibility of external changes, and Git ownership of the actual Liffs. Choose the layout based on this run. A nested vault is only an alternative to the workspace vault.
3. **Roadmap as mandatory proof.** A dedicated expandable Obsidian view shows the current project structure plan. Using the same test copy, check in Obsidian, the TUI, and `lif roadmap` whether milestones, epics, packages, and tasks are placed and sorted the same way. Compare inclusion rules and unplanned work against Lif. Check whether `lif roadmap --json` returns packages completely in the concrete project configuration, and whether every opened item resolves to its canonical Liff. The view should use Lif's parent relations and project rules. A static Markdown or HTML output does not cover this interaction.
4. **Try Kanban and write rules.** Group the existing TaskNotes Kanban view by Lif status. Create a task, and edit the body and selected flat properties in the Lif form. Move a card by drag-and-drop once validly and once invalidly. Also try to create a task without the milestone that the test configuration requires. When Lif rejects the action, the draft or card stays, Obsidian shows the Lif error, and the affected Liff file gets no invalid change. Check that the ID, parent relation, and nested extra data survive a valid status change. [TaskNotes Kanban](https://tasknotes.dev/obsidian/views/kanban-view/) · [Lif hooks and gates](../../wiki/reference/configuration/hooks.md)
5. **Walk through the context workspace.** Open the active Liff on the left in the main area. On the right, show context-dependent Bases for the parent, direct sub-issues, and dependencies. A Base in the sidebar relates `this` to the active file. Check whether Lif IDs resolve to the actual files, and whether the dependencies match Lif even when only `blocking` or `blocked_by` is set on one side. Open a task from the roadmap, jump to a sibling item through the parent, and check whether the right side follows at every step. [Bases syntax](https://obsidian.md/help/bases/syntax) · [Workspaces](https://obsidian.md/help/plugins/workspaces)

**Decision after the spike.** Obsidian is recommended as a full desktop frontend for this Lif workflow if the roadmap shows the project structure plan correctly and interactively, the context navigation follows along, and the write actions apply the same project rules as the TUI. Record the more practical vault layout, the differences from the TUI, and the remaining hurdles. The decision about the HTML interface rests on this finding.

**Later delivery.** Consider an optional Lif init integration, for example `lif init --obsidian`. When setting up a project, it could prepare a selectable vault and provide the plugin build, Bases, and workspace layout. Check separately whether and which steps the Obsidian CLI can take over. Also open: how to handle existing vault settings, and how to ship and update the plugin build. The trial uses manual setup and needs no upstream change or approval. [Lif init](https://rierek.github.io/lif/reference/commands/lif-init/) · [Obsidian CLI](https://obsidian.md/help/cli)

## 1. Which files does Obsidian open?

A Liff is already a Markdown note with YAML frontmatter. Title, type, status, priority, and tags can be shown directly. The ID comes from the file name. The comment `# <id>` in the frontmatter documents it. `parent`, `blocking`, and `blocked_by` contain Lif IDs. Obsidian can show these values. A clickable link needs a mapping from ID to the actual file path. [Liff format](../../wiki/reference/item-file-format.md)

**Option A · Project as vault.** For a new project, open the checkout in Obsidian. In the existing `.lif.yml`, set the key `lif.path` to, for example, `Planung/Items`. This gives the following layout:

| Location in the checkout | Content |
| --- | --- |
| `Planung/Items/` | Canonical Liffs, readable by Lif and Obsidian |
| `Planung/Backlog.base` | Saved Obsidian views for the same Liffs |
| `Planung/Notizen/` | My own meeting notes and drafts |

The separation has a technical reason. Lif loads Markdown recursively from its store. A meeting note placed there could be read as an item. In a Base, restrict the path to the items, and hide `attachments/` and, for active views, `archive/`. [Store resolution](../../wiki/reference/configuration/index.md) · [Obsidian Bases](https://help.obsidian.md/bases)

**Option B · Show an existing store in a personal vault.** In the project, find the actual directory with `lif path`. On the desktop, link the whole folder as `Lif/<project>/Items` into a spatially separate vault. A folder link also covers newly created files and files renamed by Lif. Obsidian requires non-overlapping targets and ignores links between folders of the same vault. For a second computer, the target checkout and the link must match locally. [Obsidian on symlinks, file watching, and sync](https://help.obsidian.md/symlinks)

**Special case in this repository.** The checked-in configuration sets `lif.path: ../.beans` and `lif.anchor: repo-root`. So first run `lif path` in the checkout in question, then `git -C "<resolved store>" rev-parse --show-toplevel`. This shows which repository can hold the item files, or whether the store lies outside every Git working copy. For this data, Option B suits a display trial. Changing the shared store would also affect the other worktrees. [Project configuration](../../.lif.yml)

## 2. Three views of the same data

**Roadmap as an interactive tab.** The Obsidian command "Lif: Open roadmap" shows the project structure as a tree. Each row shows title, type, and status. Arrow keys and mouse operate the same selection. Expanding an epic and opening its detail view are separate actions, so the position in the tree is kept.

| What I want to do | How the tab responds |
| --- | --- |
| Get an overview of a line of work | Expand a milestone or set an epic as focus. A breadcrumb leads back to the full view. Unplanned items stay reachable from the full view. |
| Find a task | Search by title or ID, and filter by status, type, or tag. Matches keep their ancestors as context. When the filter is cleared, the previous expansion state returns. |
| Read an item | The selection opens a detail bar with description and relations. A separate command opens the canonical Liff in the editor. |
| Change the order | Move siblings by drag-and-drop or keyboard. The view takes over the order confirmed by Lif. |
| Change a status | Select a status valid in the project. If a project rule is violated, the item stays selected and the feedback appears right at the action. |
| Work in parallel with an agent | After a file change or a Git pull, the tree refreshes automatically. Selection and expanded branches are kept through the Lif IDs, even when the file path changes. |

**Backlog and tasks.** A Base can show the same Liffs as a table with title, status, priority, type, and tags, or as cards. One view "In progress" filters by project status. A second shows open tasks per epic, using the parent ID. For "What can I start now?", Lif gives the right answer with `lif list --ready`. A simple filter on an empty `blocked_by` would miss blocks that are set on the other item under `blocking`. [Relations and read semantics](../../wiki/reference/item-file-format.md) · [Bases](https://help.obsidian.md/bases)

**TaskNotes before adapting the write path.** For a first trial, capture only Liffs with `type: task` through property-based identification. Map the title to `title`, turn off the option for the title as file name, and adapt the status and priority values to the concrete Lif profile. This shows whether the task list offers more in daily use than the Base. Before enabling writes, check the Git diff on a test task after a status change: do the ID, file name, ID comment, timestamps, extra fields, and relations still match? A click in TaskNotes writes frontmatter directly and bypasses the Lif write rules. In the fork, also route status changes and body changes through Lif. The free Markdown or properties editor remains a separate editing path. The spike examines validation before writing for the actions that the plugin offers. [TaskNotes settings](https://tasknotes.dev/settings/) · [Field mapping](https://tasknotes.dev/settings/task-properties/) · [Task interaction](https://tasknotes.dev/features/task-management/)

## 3. Commit, push, pull, and stash directly in the vault

With Option A, a desktop Git plugin can work with the existing checkout and its GitHub remote. **VaultBranch** documents the wanted combination, including stash and restore. **Obsidian Git** documents diff, selective staging, commit, pull, and push. For the full desktop flow including stash, VaultBranch is therefore a concrete pilot candidate. [VaultBranch](https://community.obsidian.md/plugins/vaultbranch) · [Obsidian Git](https://publish.obsidian.md/git-doc/Features)

A typical flow: **pull** before editing, then check the affected Liff in the diff, stage selectively, commit, and push. If an incoming state must be integrated first while changes are open, **stash** the local changes, pull, apply the stash, and resolve possible conflicts. A stash stays local. Only the pushed commit is available on the other computer. For a conflict in the same item, also check the frontmatter and relations, then run `lif check`. [Git stash](https://git-scm.com/docs/git-stash)

With Option B, the vault repository versions only the symlink. In a local trial with two Git repositories, the link had Git mode `120000`. After a change through the link, the vault stayed clean and only the store repository reported the changed Markdown file. **For Git operation from Obsidian, open the checkout with the actual Liffs as the project vault**, or use a Git client in the vault whose selection of the store repository is confirmed separately. A push of the personal vault alone does not transfer the Liffs. For iOS, a separate device trial is still needed. The documented VaultBranch flow applies to desktop.

## 4. Implementation with the existing Lif interfaces

The desktop plugin registers its own Obsidian view. On opening, it reads `lif roadmap --json` in the project context. Lif returns hierarchy, order, and unplanned items. The plugin keeps selection, filter, focus, and expanded nodes as local view state. It resolves the selected ID through the current `item.path` in the visible store. The integration needs neither a running Lif server nor a prior change or approval in the Lif project. [Roadmap command](../../internal/commands/roadmap.go) · [JSON schema](../../schemas/roadmap.schema.json)

File events for create, change, rename, and delete trigger a batched refresh. This matters especially after a pull with many single changes. An older query result must not overwrite a newer view. If an event is missing with the symlink, the tab reloads when it regains focus. A manual refresh command adds to this path. If loading fails, the tab shows the last successful state with a timestamp.

For new items, the spike uses `lif create`, and for body and property changes `lif update`. It starts the commands in the right project context, evaluates Lif errors and warnings, and checks the trust status with `lif hooks`, so that project gates are actually active in the trial. If the Lif connection needed for checking and writing is not available, the draft stays open. For status changes, the plugin uses `lif update` with the ETag received on read and `--if-match`. A conflict loads the current state before the user decides again. For sorting, the plugin translates the target position into, for example, `lif order <id> --before <sibling-id>`. Changing the parent item would be a separate action. After every mutation, the tab reads the confirmed state from Lif. The CLI access described here requires a desktop with Lif installed. An interactive mobile view needs a separately verified data connection. [Write rules](../../wiki/reference/item-file-format.md) · [Order](../../internal/commands/order.go)

## 5. How to decide on the idea

| Trial in an example project | Decision criterion |
| --- | --- |
| Milestone → epic → package → task; then rename the task with Lif and refresh the roadmap | The links lead to the right file before and after the rename. |
| An agent changes a status externally; the vault stays open | The open tab shows the new value automatically. Selection, filters, and expanded branches are kept. |
| Reorder siblings by drag-and-drop, then close and reopen the tab | The order in the tab matches the Lif output. Parent assignment and selection are kept while reordering. |
| The TaskNotes fork changes a status through Lif; then read the saved change and try an invalid status change | The diff contains only the expected changes. Relations, ID, and extra fields are kept. The rejected action does not change the file. |
| Two checkouts with a GitHub remote; stash a change, pull, apply, commit, and push | The second checkout receives the actual Liff with the same content. |
| An epic has direct tasks, a block maintained on one side only, and unplanned work | Roadmap and ready view match Lif. Own hierarchy logic is unnecessary. |

**Verification status.** File format, project configuration, roadmap renderer, and JSON schema were checked at repository state `4aa30c3`, and the plugin features against their documentation. The Git behavior of the symlink was reproduced locally. Obsidian rendering, both vault layouts, refresh in the open vault, the validated write path in the TaskNotes fork, and the cross-device GitHub sync are open practical tests.
