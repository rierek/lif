---
title: "Upgrading"
description: "Breaking changes with old form, new form and migration step, plus how to check your project after an upgrade."
---

This page is the upgrade guide. It covers the GitHub owner rename in 0.14.1 and the move of an existing install and project from the former product name, beans, to Lif. Lif is a hard cut for names: the binaries, flags, environment variables, JSON keys, GraphQL names and integration files all have new names, and the old names are gone. There is no `beans` alias and there is no migration command. Your data does not need migrating: a project's item files, IDs and ID prefix stay exactly as they are, and the legacy data names (`.beans/`, `.beans.yml`, section key `beans:`, `BEANS_PATH`) keep being read in place, so a project works with `lif` the day you install it.

Do not assume a specific past or future release is compatible with your data purely from a version number; verify it against your own project as described below, since this document cannot make version-specific compatibility guarantees on your behalf.

## Before upgrading: back up your data

Because the store directory is meant to be tracked in the same version control system as your code, commit any pending item changes (or otherwise snapshot the store directory) before installing the new binaries, so that you can diff or revert if something behaves unexpectedly.

Do not rely on any binary's internal safety mechanisms as a substitute for your own backup; those mechanisms exist to protect against interrupted internal operations, not to replace normal version control hygiene.

## Review changes before upgrading

Review the [Releases](../../releases/) pages for the version you are upgrading to, paying particular attention to changes marked as breaking; each release's notes are generated from the Conventional Commits merged since the previous tag. For unreleased changes, review the [commit history](https://github.com/rierek/lif/commits/main) directly. The project uses Conventional Commit prefixes such as `feat:`, `fix:`, `perf:`, and `refactor:`; a `!` in the commit type or scope marks a breaking change.

## Upgrade guide: breaking changes

Each entry lists the old form, the new form and the migration step. Work through the groups that apply to your setup; the order does not matter. Start with [Who must act (0.24)](#who-must-act-024). The 0.24 changes are the latest, then come the 0.23, 0.16 and 0.15 changes; the owner rename comes from 0.14.1; the other groups come from the rename from beans to Lif.

### Who must act (0.24)

0.24 replaces the web UI. Your item files stay as they are, and nothing needs migrating.

| If you … | Do this |
| --- | --- |
| reach the server with an access token | Sign in once more in every browser. See [Sign-in](#lif-serve-signs-in-each-browser-024). |
| have a script that uses `?token=` | Send `Authorization: Bearer <token>` instead. |
| have a script that runs `lif delete` to remove files | Also run `lif trash empty -f <id>`. See [Deletes go to the trash](#deletes-go-to-the-trash-024). |
| have a script that runs `lif archive` | Check the exit code: it now refuses some items. See [Archive moves are checked](#archive-moves-are-checked-024). |
| have a script that runs `lif order --before` or `--after` | Name a sibling with the same status. See [Order](#order-is-kept-per-parent-and-status-024). |
| keep bookmarks of the web UI | Nothing. `/` now opens **Start** (before: the Backlog). `/planning` opens **Items**, `/planning/board` the **Board**, `/workspace/<id>` opens **Start**, `?item=<id>` still opens the item. Other query parts are dropped. |
| chose a theme in the browser | Choose it again under **App settings**: **Light**, **Dark** or **System** (the old **Auto**). |
| set `display.theme` to colour the web UI | Nothing to do. The web UI ignores the key and has no `frappe` or `macchiato` scheme. The CLI and the TUI still use it. |
| use the agent hub | Set `agent.enabled: true`. See [The agent hub](#lif-serve-serves-the-agent-hub-only-when-asked-024). |
| have a config file written by an older `lif init` and do not use the hub | Set `enabled: false` under `agent:`. That file holds `true`, so its hub stays on. |
| used agent chat, workspaces, changes, the terminal or the Run button in the browser | They are no longer in the browser. The server keeps them in its API when the hub is on. |
| have worktrees with item changes that are not merged | Merge them before you upgrade, or turn the hub on. With the hub off they are ignored, and the server names them at start. |
| show lif inside a frame on another page | Open it in a tab of its own: lif now refuses to be framed. |

**Back to 0.23.** Install 0.23 again and start it on the same store. Your items load as before. Before you go back, restore from the trash what you want to keep: 0.23 does not show the trash. 0.23 deletes for good, serves the hub unless `agent.enabled` is `false`, and asks you to sign in again.

### lif-serve serves the agent hub only when asked (0.24)

The agent hub (agent chat, worktree workspaces, terminal, file changes, editor) is off unless the config file turns it on. To keep it, set `enabled: true` under `agent:` in `.lif.yml` (or `.beans.yml`) and restart `lif-serve`. Add the `agent:` line only if the file has none: with a second one, `lif` and `lif-serve` refuse the file.

```yaml
agent:
    enabled: true
```

Who must act: a project that uses the hub and whose config file has no `agent.enabled` line. A config file written by `lif init` before 0.24 holds `enabled: true`, so its hub stays on; set it to `false` if you do not use the hub.

| Old form | New form | Migration step |
| --- | --- | --- |
| no `agent.enabled`: hub on | no `agent.enabled`: files-only mode, as `false` | Set `enabled: true` as above. |
| item edits in the web UI go to the worktree that holds the item | with the hub off they go to the project's own store; existing worktrees are ignored and named at start | Nothing is deleted. Merge item changes that exist only in a worktree, or turn the hub on. |
| `--allow-remote-agent`, `--allow-remote-terminal` serve the hub | with the hub off they have no effect, and the server says so at start | Turn the hub on as above; the flags can stay. |
| `lif init` writes `enabled: true` | `lif init` writes `enabled: false` | Set `true` in a new project that needs the hub. |

### lif-serve signs in each browser (0.24)

Only for a server that asks for the access token (`--require-token`, `--public-url`, `--host`).

| Old form | New form | Migration step |
| --- | --- | --- |
| the cookie `lif_token_<port>` held the access token | each browser has a session of its own; the old cookie does not count | Sign in once more in every browser, with the printed address or the token on the sign-in page. |
| `?token=<token>` worked on every path and method | it signs a browser in on a page (GET that accepts `text/html`); scripts, `/api/`, WebSockets and other methods get 401 | A script sends `Authorization: Bearer <token>`. |
| a browser without a sign-in got the text of a 401 | it gets the sign-in page with status 200; a request that does not accept `text/html` still gets 401 | A script that checks the status sends no `Accept: text/html`. |
| with `--public-url` one cookie for the host | each address, such as the public URL and `http://127.0.0.1:<port>`, needs a sign-in of its own; with an `https://` public URL Safari keeps none on a plain `http://` address | Open lif under the public URL. |
| no device list | a kept token (`--token-file`, `LIF_SERVE_TOKEN`) also keeps a list under `~/.lif/devices/`; without a writable home folder it stays in memory, and the log says so | Give the service a home folder, or sign in again after each restart. |
| two servers on one store may have two tokens | each start signs the devices of the other token out | Start both with the same token file and the same remote flags. |

### Requests lif-serve answers differently (0.24)

These hold for every server, also on loopback without a token.

| Old form | New form | Migration step |
| --- | --- | --- |
| `/api/graphql/` and `/playground/` redirected to the path without the last slash | no redirect: `/api/graphql/` answers 404, `/playground/` shows the app | Remove the last slash. |
| any page could show lif in a frame | the web UI refuses to be framed | Open lif in a tab of its own. |
| a search text of any length, also in `lif list --search` | at most 1,024 bytes; a longer one is an error that names the limit | Shorten the text. |
| a GraphQL subscription by `POST` answered with the first event | refused with an error | Use a WebSocket. |

### itemChanged and archived items (0.24)

| Old form | New form | Migration step |
| --- | --- | --- |
| the `itemChanged` subscription delivered archived items in the snapshot and in its events | archived items stay out unless the subscription passes `includeArchived: true`; an item archived while the subscriber holds it arrives as `DELETED`, one restored from the archive as `CREATED` | A client that shows archived items subscribes with `itemChanged(includeArchived: true)`. |

### Deletes go to the trash (0.24)

If you use the command line: `lif delete` no longer removes the file for good, it moves the item with its attachments to the trash. `lif trash list` shows the trash, `lif trash restore <id>` brings an item back, and `lif trash empty` removes the items for good.

| Old form | New form | Migration step |
| --- | --- | --- |
| `lif delete`, delete in the terminal UI and the mutation `deleteItem` removed the item file | the item moves to `.trash/` in the store, which Git ignores, and its ID stays taken | A script that wants the files gone also runs `lif trash empty -f <id>`. |
| `pkg/itemcore`: `Core.Delete(id)` removed the file and left the links | `Core.Delete(id, ifMatch)` moves the item to the trash and removes the links to it | Pass `nil` to delete without an etag check, and drop a `RemoveLinksTo` call before it. `Core.PurgeTrashed(id)` removes the files. |
| `itemgraph.RedundantEdges`, with the types `Edge` and `RedundantEdge` | the same names in `pkg/item` | Import `github.com/rierek/lif/pkg/item`. |

### Archive moves are checked (0.24)

| Old form | New form | Migration step |
| --- | --- | --- |
| `archiveItem(id)` moved an item of any status | only an item with an archive status moves; a worktree version, an unsaved item or an existing file of that name in `archive/` refuses the move with `VALIDATION_ERROR` | Complete or scrap the item first. |
| `lif archive` moved every finished item or stopped at the first failure | it goes on past a refused item (the rules above), prints how many it archived and each refused one with its reason, and exits non-zero; with `--json` the answer carries `count` and `refused: [{id, error}]` | A script that expects all or nothing checks the exit code. |
| `pkg/itemcore`: `Archive(id)`, `Unarchive(id)` | `Archive(id, ifMatch)`, `Unarchive(id, ifMatch)`, under the rules above | Pass `nil` to move without an etag check. |
| `pkg/itemcore`: `LoadAndUnarchive(id)` | removed | Call `Unarchive(id, nil)`, then `Get(id)`. |

New, not breaking: `UpdateItemInput.archived`, the field `Item.archived` and `itemChanged(onlyArchived: true)`; see [GraphQL](../../reference/graphql/).

### Order is kept per parent and status (0.24)

| Old form | New form | Migration step |
| --- | --- | --- |
| `lif order <id> --before/--after <other>` took any sibling with the same parent | the sibling must also have the same status, else the command fails | Set the status first, or name a sibling with the same status. |
| an archived item could be ordered | it is refused | Unarchive it first: **Unarchive** in the web UI, or `lif graphql 'mutation { updateItem(id: "<id>", input: {archived: false}) { id } }'`. |

### Error code of an ambiguous link target (0.24)

| Old form | New form | Migration step |
| --- | --- | --- |
| removing a link whose target is a short ID of more than one item: `FILE_ERROR` | `VALIDATION_ERROR`, in the API and with `--json` | Match on the code, not the message; use the full ID. |

### CLI, tasks and filters (0.23)

| Old form | New form | Migration step |
| --- | --- | --- |
| on Windows, task, hook and worktree setup commands ran in `sh`; the web terminal and the run command used `$SHELL` | all of them run in PowerShell | Rewrite `sh` steps and run commands for [PowerShell](../../reference/configuration/tasks/). |
| a gate ran once per write | it can run up to 21 times when other writes change the item meanwhile | Make gate tasks [safe to repeat](../../reference/configuration/hooks/#stages-and-gates). |
| `lif create ""` created an item named `Untitled` | it is refused | Leave the title out of [`lif create`](../../reference/commands/lif-create/) to get the default name. |
| an invalid search query exited with 1 | it exits with 0 and searches the words as plain text | Do not use the exit code to detect a bad [search query](../../reference/search-syntax/#limits). |
| the blocking filters saw `blocking` links only, also of finished blockers | they count links stored on either item and skip completed or scrapped blockers | Check scripts that use [`--has-blocking` or `--no-blocking`](../../reference/commands/lif-list/) and the [GraphQL filters](../../reference/graphql/). |

### Go package `pkg/itemcore` (0.23)

| Old form | New form | Migration step |
| --- | --- | --- |
| `Core.Update` without If-Match wrote over a newer state of the item; `WithExpectedETag(etag)` added a check | `Core.Update` without If-Match checks the etag of the item it is given and returns `ETagMismatchError` for an outdated copy; the option is gone | Remove the option. On the error, read the item again and apply the change to it. A copy of a never-saved item (`WithPersist(false)`) that was read before its first update is not checked: the last write wins. Only Go programs that import the package are affected. |
| `Core.Update` with If-Match compared only the If-Match value | the given item must also be of that state, else `ETagMismatchError` | Read the item again and apply the change to it. |
| `Core.Search` returned an error for an invalid query | it searches the words of the text as plain text and returns no error | Do not use the error to detect an invalid query. |
| `Core.Update` wrote to the `Path` and `Slug` of the given item | it overwrites both with those of the stored item | Move a file with `PlanRenameSlug` and `ApplyRename`, `Archive` or `Unarchive`. |

### lif-serve network defaults (0.15)

| Old form | New form | Migration step |
| --- | --- | --- |
| `lif-serve` listens on all interfaces | `lif-serve` listens on `127.0.0.1` | For LAN, Docker or VPN access pass `--host <address>`. |
| no authentication beyond loopback | an access token, new on every start | Open the printed `/?token=<token>` address once in the browser; scripts send `Authorization: Bearer <token>`. |
| terminal available from the network | terminal off beyond loopback | Pass `--allow-remote-terminal` if you need it; the token is still required. |
| `--cors-origin '*'` allows every origin to change data | `*` only lets every page read answers | List the origins that may change data in `--cors-origin`. |

### lif-serve origin default (0.16)

| Old form | New form | Migration step |
| --- | --- | --- |
| a page on any local port (`http://localhost:*`, `http://127.0.0.1:*`) could change items and open the terminal | only the server's own origin may; another local port gets 403 | Name the dev server of the UI: `--cors-origin http://localhost:5173` (or `server.cors_origins`). A port wildcard brings the old behaviour back and the risk with it: any local page can run project hooks and open a shell. |
| `--cors-origin` replaced the default list | `--cors-origin` adds to the server's own origins | Nothing to repeat: `localhost` and `127.0.0.1` on the server's port always work. |
| `--cors-origin '*'` let a page on any local port send changes and open the terminal | `*` only sets the CORS header `Access-Control-Allow-Origin: *`, so any page can read answers; only the server's own origin may change items or open the terminal | Name the origins that may change data, for example `--cors-origin http://localhost:5173`. |

### JSON output and CLI behaviour (0.15)

| Old form | New form | Migration step |
| --- | --- | --- |
| `lif init` overwrites an existing config | `lif init` stops with an error | Use `lif init --force` to replace the config on purpose. |
| `show --json` body starts with a newline | no leading newline, as in `create --json` | Remove trimming workarounds. |
| refused create: `FILE_ERROR` | `VALIDATION_ERROR` | Match on the code, not the message. |
| I/O failure on update: `VALIDATION_ERROR` | `FILE_ERROR` | Match on the code, not the message. |
| applied `lif rename --json` prints the plan and the result | prints only the result | Parse stdout as one document; use `--dry-run --json` for the plan. |
| `lif check --json` cycle `link_type` `blocked_by` | `blocking` (`blocking+parent` for a blocker in its own subtree) | Read both fields as one set of links. |

### GitHub owner and Go module path (0.14.1)

The GitHub owner changed from `xRiErOS` to `rierek` in 0.14.1. The repository is now `https://github.com/rierek/lif`. GitHub redirects old repository URLs, but the Go module path changed, so `go install` with the old path fails.

| Old form | New form | Migration step |
| --- | --- | --- |
| `go install github.com/xRiErOS/lif/cmd/lif@latest` | `go install github.com/rierek/lif/cmd/lif@latest` | Use the new path in scripts and CI jobs. In Go code that imports Lif packages, replace `github.com/xRiErOS/lif` with `github.com/rierek/lif`. |
| tap `xRiErOS/lif` (`brew install xRiErOS/lif/lif`) | tap `rierek/lif` (`brew install rierek/lif/lif`) | Run `brew uninstall --cask lif`, then `brew untap xRiErOS/lif`, then `brew install rierek/lif/lif`. |
| `curl … raw.githubusercontent.com/xRiErOS/lif/main/install.sh \| sh` | `curl … raw.githubusercontent.com/rierek/lif/main/install.sh \| sh` | Use the new URL. The default of `LIF_REPO` is now `rierek/lif`; set `LIF_REPO` only for a fork. |
| `nix profile install github:xRiErOS/lif` | `nix profile install github:rierek/lif` | Remove the old profile entry with `nix profile remove lif`, then install from the new flake reference. |
| git remote `https://github.com/xRiErOS/lif.git` | `https://github.com/rierek/lif.git` | Run `git remote set-url origin https://github.com/rierek/lif.git` in each checkout. |

### Binaries and the path flag

| Old form | New form | Migration step |
| --- | --- | --- |
| `beans` | `lif` | Install the new binary and replace every call in scripts, shell functions, CI jobs and agent instructions. |
| `beans-serve` | `lif-serve` | Replace the call; the default port and the routes are unchanged, and the data-path flag follows the `--lif-path` rename below. |
| `bt` / `beans-tui` | `lif tui` | Replace the call; the terminal UI is a subcommand of `lif` and needs no separate install. Existing config in `~/.config/beans-tui/` is still read as a fallback; see [Settings and themes](../../reference/tui/settings-and-themes/). |
| `--beans-path` | `--lif-path` | Replace the flag in every script and in `lif-serve` and `lif tui` calls. |

There is no `beans` alias: a script that still calls `beans` fails with `command not found` after you remove the old binary. Remove the old binaries once everything calls `lif`.

### Installer variables

| Old form | New form | Migration step |
| --- | --- | --- |
| `BEANS_REPO` | `LIF_REPO` | Rename the variable wherever you pipe `install.sh` into a shell (CI jobs, provisioning scripts, dotfiles). |
| `BEANS_BIN_DIR` | `LIF_BIN_DIR` | Same. |
| `BEANS_VERSION` | `LIF_VERSION` | Same. |

### Homebrew

| Old form | New form | Migration step |
| --- | --- | --- |
| cask `beans` from tap `xRiErOS/beans` | cask `lif` from tap `rierek/lif` | Run `brew uninstall --cask beans`, then `brew untap xRiErOS/beans`, then `brew install rierek/lif/lif`. |

### Contributor tooling

These apply if you build Lif from a checkout and use its `just` recipes.

| Old form | New form | Migration step |
| --- | --- | --- |
| `BEANS_BIN_DIR` (install directory of `just install`) | `LIF_BIN_DIR` | Rename the variable in your shell profile. |
| `BEANS_WIP_SUFFIX` | `LIF_WIP_SUFFIX` | Same. |
| `BEANS_INSTALL_FORCE` | `LIF_INSTALL_FORCE` | Same. |
| `BEANS_RELEASE_REMOTE` | `LIF_RELEASE_REMOTE` | Same. |
| `BEANS_PORT` | `LIF_PORT` | Same. |
| `BEANS_DEMO_ROOT` | `LIF_DEMO_ROOT` | Same; the demo session and default root are named `lif-demo` and `/tmp/lif-demo`. |
| git config key `beans.installHome` | `lif.installHome` | In the checkout that you install from, run `git config --local lif.installHome true` before `just install`. |

### JSON keys

Machine-readable output uses the new vocabulary. A parser that reads an old key finds nothing; there are no doubled keys.

| Old key | New key | Where | Migration step |
| --- | --- | --- | --- |
| `bean` | `item` | `lif milestones --json` entries; message envelopes of single-item results | Read `item`. |
| `beans` | `items` | message envelopes of multi-item results, for example a failed batch (`{"success": false, "items": [...], "count": n}`) | Read `items`. |
| `bean_id` | `item_id` | entries of `broken_links` and `self_links` in `lif check --json` (`cycles` entries never had it; they carry `link_type` and `path`) | Read `item_id`. |
| `bean_issues` | `item_issues` | `lif check --json` | Read `item_issues`. |
| `epics` / `features` arrays inside a milestone or the unscheduled group | one ordered `containers` array whose entries hold an `epic` or a `feature` | `lif roadmap --json` | Iterate `containers` instead of two arrays. |

### GraphQL

The schema printed by `lif graphql --schema` is the reference. Every name that contained the old noun changed, including fields and arguments:

| Old name | New name |
| --- | --- |
| type `Bean` | `Item` |
| query `bean(id:)`, `beans(filter:)` | `item(id:)`, `items(filter:)` |
| input `BeanFilter` | `ItemFilter` |
| mutations `createBean`, `updateBean`, `deleteBean`, `archiveBean`, `saveBean`, `saveDirtyBeans` | `createItem`, `updateItem`, `deleteItem`, `archiveItem`, `saveItem`, `saveDirtyItems` |
| inputs `CreateBeanInput`, `UpdateBeanInput` | `CreateItemInput`, `UpdateItemInput` |
| query `hasDirtyBeans` | `hasDirtyItems` |
| subscription `beanChanged`, type `BeanChangeEvent` | `itemChanged`, `ItemChangeEvent` |
| fields of `BeanChangeEvent`: `bean`, `beans`, `beanId` | fields of `ItemChangeEvent`: `item`, `items`, `itemId` |
| field `Worktree.beans` | `Worktree.items` |
| fields `beanId` on `AgentSession` and `ActiveAgentStatus` | `itemId` |
| argument `beanId` of `agentSession`, `agentActions`, `agentSessionChanged`, `sendAgentMessage`, `stopAgent`, `setAgentPlanMode`, `setAgentActMode`, `setAgentEffort`, `setAgentPendingInteraction`, `clearAgentSession`, `executeAgentAction` | `itemId` |

Migration step: search your saved queries, scripts and client code for those names and replace them, then run the query again. A subscription client that read `beanChanged { bean { … } }` now reads `itemChanged { item { … } }`. `lif graphql --schema` lists every current name.

### Web UI

| Old form | New form | Migration step |
| --- | --- | --- |
| deep link `?bean=<id>` | `?item=<id>` | Update bookmarks and shared links. |
| `localStorage` keys `beans-planning-chat`, `beans-changes-pane`, `beans-filter-text`, `beans-split-<panel>` | not read: the web UI of 0.24 keeps its own keys | None required. The old keys stay unused in the browser and can be cleared in the browser's developer tools. |

### Error code

| Old form | New form | Migration step |
| --- | --- | --- |
| `NO_BEANS_DIR` (the `code` of a `--json` error) | `NO_LIF_DIR` | Update every script or agent that matches on the code. |

### Stale search cache

Lif builds its search index in memory on every search and stores nothing on disk. The old `~/.beans/index/` directory, and a `~/.lif/index/` directory left by an earlier 0.x build, are no longer used and are safe to delete: `rm -rf ~/.beans/index ~/.lif/index`.

### Claude Code plugin, hooks and command

| Old form | New form | Migration step |
| --- | --- | --- |
| plugin `beans-prime@beans` | plugin `lif-prime@lif` | The old plugin's hooks call `beans prime`, which no longer exists. In Claude Code run `/plugin uninstall beans-prime@beans`, remove the old marketplace with `/plugin marketplace remove beans`, add the Lif marketplace with `/plugin marketplace add rierek/lif`, then run `/plugin install lif-prime@lif`. |
| hand-written hooks in `.claude/settings.json` that run `beans prime` | hooks that run `lif prime` | Edit both the `SessionStart` and the `PreCompact` hook command. |
| slash command `/beans-release-notes` | `/lif-release-notes` | Use the new name. |

### OpenCode plugin

| Old form | New form | Migration step |
| --- | --- | --- |
| `.opencode/plugin/beans-prime.ts` | `.opencode/plugin/lif-prime.ts` | Copy `lif-prime.ts` from the repository into `.opencode/plugin/` and delete the old `beans-prime.ts`. A stale copy runs `beans` and silently does nothing. |

### zsh widget

| Old form | New form | Migration step |
| --- | --- | --- |
| file `extras/zsh/beans-pick.zsh` | `extras/zsh/lif-pick.zsh` | Replace the `source` line in `.zshrc` with the path of the new file. |
| widget `beans-pick-widget` | `lif-pick-widget` | Rebind it if you bound the widget by name. |
| variable `BEANS_PICK_KEYBIND` | `LIF_PICK_KEYBIND` | If you bound a custom key, set the new variable before the `source` line; the old variable is no longer read. The default stays `^[i`. |

### Workspace port variables

Where `lif-serve` exports a workspace port to shell and run sessions, it exports `LIF_WORKSPACE_PORT` and, with the same value, the old variable `BEANS_WORKSPACE_PORT`. User scripts keep working; read `LIF_WORKSPACE_PORT` in new scripts.

## Optional rename of legacy data names

The rename in this section is optional. Lif reads legacy data names in place and never renames them for you, and nothing stops working if you leave them. Item files and ID prefixes do not change in either case: only the container names listed here move, the files inside the store keep their names, contents and IDs.

`lif check` reports every legacy name in use as a warning, in a `Legacy names` section, and never changes its exit code for them. These are the warnings (paths shown here as `<dir>`, `<path>` and `<id>`); the store directory warning ends in a different clause depending on where the directory name comes from, see the table below:

```
Legacy names
  ! config file .beans.yml is a legacy name: run `git mv .beans.yml .lif.yml` in <dir>
  ! section key beans: in .beans.yml is a legacy name: rename the key to lif:
  ! store directory .beans is a legacy name: run `git mv .beans .lif` in <dir>, then change path: .beans to path: .lif in .beans.yml, and run `git mv .beans.yml .lif.yml`
  ! environment variable BEANS_PATH is a legacy name: export LIF_PATH instead
  ! worktree root <path> is a legacy name: remove the remaining worktrees, then delete <path>; new worktrees go to ~/.lif/worktrees/<name>
  ! worktree <path> is on legacy branch beans/<id>: finish or remove it, or run `git branch -m beans/<id> lif/<id>`
```

Each warning has one step:

| Legacy name | Step |
| --- | --- |
| config file `.beans.yml` | `git mv .beans.yml .lif.yml` |
| section key `beans:` | Edit the config file and change the top-level key `beans:` to `lif:`. |
| store directory `.beans` | `git mv .beans .lif`, then change the name wherever it is set. The warning says which: for a name from the config file, `path: .beans` to `path: .lif` in that file (plus `git mv .beans.yml .lif.yml` if the config file is legacy too); for a name from `LIF_PATH` or `BEANS_PATH`, point the variable at the new directory (warning text `then point LIF_PATH at the new directory`); for a name from the flag, pass the new directory to `--lif-path` (warning text `then pass the new directory to --lif-path`); for the default name, nothing more. Other tools that name the directory, such as CI jobs or ignore files, need the same edit. |
| variable `BEANS_PATH` set and non-empty | Export `LIF_PATH` with the same value and unset `BEANS_PATH`. With both set and no config file found, `lif` fails with an error that names both. |
| worktree root `~/.beans/worktrees/<project>` in use | Finish or remove each remaining worktree in that root, then delete the root directory. New worktrees go to `~/.lif/worktrees/<project>/`. |
| a worktree on a `beans/<id>` branch | Finish or remove the worktree, or rename its branch with `git branch -m beans/<id> lif/<id>`. New worktrees are created on `lif/<id>`. |

A complete rename of a project that uses all three file-system names is, in this order:

```sh
git mv .beans .lif
git mv .beans.yml .lif.yml
# in .lif.yml: rename the top-level key beans: to lif:, and change path: .beans to path: .lif
lif check
```

Run `lif check` afterwards; it must print no `Legacy names` section. Having a legacy name and its current name side by side at the same level (for example both `.beans.yml` and `.lif.yml`) is an error that names both, not a state to pass through; see [Configuration](../../reference/configuration/) for the exact errors and for when each one applies.

## After upgrading: validate your project

Run `lif check` against your project to validate configuration and item integrity, including broken links, self-references, and circular dependencies; `lif check --strict` additionally treats policy warnings as failures, and `lif check --fix` can automatically remove broken links, self-references and redundant blocking edges (cycles still require manual resolution; a link to the ID that a file renamed by hand still records is kept).

Run `lif path` to confirm which data directory the binary resolved. Precedence is `--lif-path`, then a found or explicitly named `.lif.yml` (or the legacy config file, when no `.lif.yml` exists) and its anchored path, then `LIF_PATH` only when no config was found, then the default `.lif` directory.

Without `lif.anchor`, a secondary worktree resolves `lif.path` relative to its own config file location and therefore uses a separate store. Set `lif.anchor: repo-root` to opt into sharing the main worktree's store. Lif also auto-renames the older `worktrees/` and `conversations/` directories inside the store to `.worktrees/` and `.conversations/` when loading a project that still has the old names.

## Verifying a specific command against your data

For any command that mutates items, verify it first against a disposable copy of your data rather than your real store, for example:

```
lif --lif-path /tmp/lif-upgrade-check/.lif init
lif --lif-path /tmp/lif-upgrade-check/.lif check
```

The explicit `--lif-path` flag overrides both your project configuration and the `LIF_PATH` environment variable, which makes it the safest way to point any exploratory or destructive command at a throwaway directory instead of your real project.

## Related pages

- [Installation](../installation/)
- [Troubleshooting](../troubleshooting/)
- [Configuration](../../reference/configuration/)
- [About](../../about/)
- [Agent onboarding](../agent-onboarding/)
- [Web server](../../reference/web-server/)
