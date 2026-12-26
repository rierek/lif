---
title: "GraphQL"
description: "The GraphQL API for items: invoke it, read the schema, run queries and mutations."
---

GraphQL is the third way to reach items, next to the Markdown files and the CLI. JSON shapes of other commands: [JSON output](../json-output/).

## What the API is and when to use it

- A script or an agent asks for exactly the fields it needs. One `items(filter)` call replaces several `lif list` calls.
- Relationships (`parent`, `children`, `blocking`, `blockedBy`) come back in one request.
- Two modes: **in-process** through `lif graphql` (no server needed) and **over HTTP** through `lif-serve` ([Web server](../web-server/)). The in-process mode has only the item operations.

The command page is [`lif graphql`](../commands/lif-graphql/).

## Invoking it

| Mode | How |
|---|---|
| CLI | `lif graphql '<query>'` (alias `lif query`). Without an argument the query is read from stdin. |
| HTTP | `lif-serve` serves `/api/graphql` (WebSocket, OPTIONS, GET, POST) and a playground at `/playground`. Default port 8080. |

Flags of `lif graphql`: `--json` (no colors; both modes print indented), `-v`/`--variables` (JSON string), `-o`/`--operation` (name, when the document has several operations), `--schema` (print the schema and exit). More than one argument is an error; empty stdin gives `no query provided (pass as argument or pipe to stdin)`.

```sh
lif graphql '{ items { id title status } }'
echo '{ items { id title } }' | lif graphql
lif graphql -v '{"id":"abc"}' 'query($id: ID!) { item(id: $id) { title } }'
lif graphql --schema
```

Over HTTP a server on loopback, the default, has no authentication; a server beyond loopback asks every client for an access token ([8h4v]). Read [Web server](../web-server/) first. The example below works against a loopback server; beyond loopback add `-H 'Authorization: Bearer <token>'`.

```sh
curl -s -X POST http://localhost:8080/api/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ items { id title status } }"}'
```

## Schema overview

One schema file holds the item operations and, next to them, operations for `lif-serve` only: worktrees, agent sessions, terminal, file changes and diffs, run and stop, open in editor. `lif-serve` serves them only when the config file sets `agent.enabled: true` ([Files-only mode](../web-server/#files-only-mode)). In the CLI mode the mutations of that group fail (`worktree support not available`, `agent manager not available`, `terminal support not available`). Some query-only fields of the group still answer in the CLI when they need no manager, such as `{ agentEnabled }`.

Item operations: `item`, `items`, `createItem`, `updateItem`, `updateItems`, `placeItem`, `deleteItem`, `completeItem`, `scrapItem`, `restoreItem`, `emptyTrash`, `trashedItems`, `extraKeys`, `copyText`, `waves`, `progress`, `integrity`, `setParent`, `addBlocking`, `removeBlocking`, `addBlockedBy`, `removeBlockedBy`, `archiveItem`, `saveItem`, `saveDirtyItems`, and the subscription `itemChanged`.

`status`, `type` and `priority` are plain `String` fields, not enums. Valid values come from the [configuration](../configuration/). Custom scalars: `Time`, `Map`.

Main fields of `Item`:

| Field | Meaning |
|---|---|
| `id`, `slug`, `path`, `title`, `body` | Identity and text. |
| `status`, `type`, `priority`, `tags`, `order` | Classification. |
| `createdAt`, `updatedAt` | Timestamps (`Time`). |
| `parent`, `children`, `blocking`, `blockedBy` | Relationships; the lists take their own `filter`. |
| `incomingLinks` | The items that link to this one, archived ones included: `kind` (`parent`, `blocking` or `blocked_by`) and `item`. A delete removes these links. |
| `etag` | Hash of the file; pass it as `ifMatch`. |
| `isDirty` | Unsaved changes in memory. |
| `archived` | Whether the file lies in `archive/`. |
| `implicitStatus`, `implicitStatusFrom` | Status derived from children or blockers. |
| `extra` | Extra front matter keys (`Map`). |

## Queries

- `item(id: ID!)`: full ID or short ID without prefix. Returns `null` if nothing matches.
- `items(filter: ItemFilter)`: all matching items, in the default sort order of `lif list`.
- `trashedItems`: the deleted items that wait in the trash, newest first: `id`, `title`, `type`, `deletedAt`.
- `progress`: `{ id completed total percent }` for every item that holds work, ordered by ID: each item of a container type, with or without content, and each other item that has children. A container counts every item below it, at any depth, and not itself; a type with `roadmap: false` below it is left out with its whole subtree. `total` is what is not scrapped, `completed` what is in another archive status, `percent` is rounded down. `lif progress` and `lif milestones` count the same way. The subscription `progressChanged` sends the whole list again when a number changes, so a client needs no query per item.
- `integrity`: `{ issueCount warningCount findings { rule itemIds items { id title archived } field value via file reason conflictLine worktree text fixable warning } }`, what `lif check` finds in the configuration, the links, the attachments and the field policy, in its order and wording. `rule` is a stable name (the list is in the schema). `field`, `value`, `via`, `file` and `reason` carry what `text` words, so a client parses no text; the schema says which rule fills which. `items` names every stored item of `itemIds` and `via`, archived ones included. The rule `unreadable-file` lists the item files a running server cannot read; the store goes on with their last known state, or without the item when the file could not be read at the start, and a command fails on those of the main store when it loads the store. `conflictLine` is the line of the first Git conflict marker (0 without one), `worktree` names the worktree of a worktree copy. `issueCount` counts the findings that are no warning (`lif check` fails on each, except an unreadable worktree copy, which it does not read), `warningCount` what fails only under `--strict`. Commit hashes (`commit-not-found`) are looked up in the repository of the configuration file; when a direct child of its directory is a clone of its own (code in `repo/`), the API reports one `commit-unverified` instead. `fixable` says that `lif check --fix` repairs the finding; the API writes no fix. The legacy-name warnings of `lif check` are not included. `integrityChanged` sends the report again after an item change that alters it; a change to an attachment directory or the git history alone shows with the next item change.
- The next item to start, the one `lif next` shows, is the first ID of `itemIds(filter: { ready: true })`; `itemIdsChanged` follows it.
- `copyText(ids: [ID!]!, format: CopyFormat!)`: the text a person copies for an agent or a chat, byte for byte what the TUI yank gives in its default view ([key bindings](../tui/key-bindings/)). The web UI copies it. `format` is `FULL` (the item file, plus a Children table when it has children: `yy`), `META` (front matter: `ym`), `TOC` (front matter and outline: `yt`), `LINE` (`ID - Title`: `yi`), `LIST` (the line plus one per child: `yl`) or `LIST_FULL` (the list, then the file of the item and of each child under one heading each: `yf`). `LIST` and `LIST_FULL` name the direct children whose status is no archive status. `LINE` takes 1 to 5000 items and gives one line each in the order of `ids`; every other format takes one. A text over 4 MiB or a wrong number of items is a `VALIDATION_ERROR`; an unknown ID fails the whole call.
- `waves(id: ID!)`: the Waves board of one item, laid out as the TUI draws it: its direct children that are not scrapped. `nodes { item column row critical }` lists them by column, then row; column 0 holds the children with neither a link nor a manual order, when there are any. `edges { from to hidden lifted critical }` lists every link between two nodes (`to` waits for `from`): `hidden` links are not drawn (they follow from other links, or close a loop), `lifted` links are between items below the two nodes, `critical` marks the critical path. The server computes the board on each call from one state of the store, so read it again after a change; add and remove a link with `addBlockedBy` and `removeBlockedBy`. An item without children gives empty lists; an unknown ID is an error.
- `projectName`, `mainBranch`: project data.
- `views`: the saved views of the web UI from `views.yml` in the store directory, as `{ views { id name query } home version }`. Without the file: the starter views "Ready", "In progress", "To review" (the two status views when their status is configured) and "Roadmap". See [Item file format](../item-file-format/#where-files-live).
- `statuses`, `types`, `priorities`: the configured names in config order. Each entry has `name` and `color`: a tone name such as `green`, a lowercase `#rrggbb` or `#rgb` code, or an empty string when the config sets no valid color. A status also has `started`: true for exactly the status `lif start` writes (`in-progress`), false for every other status, whatever the order of the configuration; types and priorities have false. The web UI reads them.

`ItemFilter` fields:

| Group | Fields |
|---|---|
| Text | `search` (see [Search syntax](../search-syntax/)); `searchIn` picks where it looks: `TITLE`, `BODY`, `META` (see [Search places](../search-syntax/#search-places)) |
| Classification | `status`/`excludeStatus`, `type`/`excludeType`, `priority`/`excludePriority`, `tags`/`excludeTags` |
| Parent | `hasParent`, `noParent`, `parentId` |
| Links | `hasBlocking`, `noBlocking`, `blockingId`, `hasBlockedBy`, `noBlockedBy`, `blockedById` |
| Blocked state | `isBlocked`, `isExplicitlyBlocked`, `isImplicitlyBlocked`, `excludeImplicitTerminal` |
| Eligibility | `eligibleParentFor`, `eligibleParentForType`, `eligibleLinkFor` |
| Archive | `excludeArchived` |

`hasBlocking`, `noBlocking` and `blockingId` count a link from either side (`blocking` of the blocker or `blocked_by` of the waiting item) and only blockers that are not completed or scrapped.

Set fields combine with AND; values inside one list are OR. The nested `children`, `blocking` and `blockedBy` fields ignore `search` and `searchIn`.

The queries include the items in `archive/`, while `itemChanged` leaves them out by default ([Subscriptions](#subscriptions)); `excludeArchived: true` leaves them out of `items`, `itemIds`, `itemIdsChanged`, the counts and the nested fields that take a filter.

The eligibility fields let the server decide what a picker offers; they work in `items`, `itemIds` and `itemIdsChanged` and combine with `search`, which keeps the relevance order in `itemIds`:

- `eligibleParentFor: [ID!]`: the items that may become the parent of all the named items. The type is a valid parent type for each of them, it is none of them nor a descendant of one, and its own status is not an archive status.
- `eligibleParentForType: String`: the same type and archive rule for a new item of that type, with nothing to exclude. Both fields set: both rules hold.
- `eligibleLinkFor: ID`: the items that may be a `blocking` or `blockedBy` target of the named item: not the item, not its descendants, not its ancestors.

An unknown ID in `eligibleParentFor` or `eligibleLinkFor` is an error naming the field and the ID, as for `descendantsOf`. The CLI and TUI pickers use the same two rules (`itemcore.ParentRule`, `itemcore.LinkRule`).

`ready: true` is the filter of `lif next` and `lif list --ready`, applied by the server with the same function (`ApplyReadyFilter`): not blocked (an ancestor's blocker counts), `excludeImplicitTerminal: true`, `excludeStatus` with `in-progress`, `draft` and every archive status, and `excludeType` with every container type (rank 1 to 3). It adds to the other fields of the filter; with `isBlocked: true` nothing matches.

## Mutations

- `createItem(input: CreateItemInput!)`: `title`, `type`, `status`, `priority`, `tags`, `body`, `parent`, `blocking`, `blockedBy`, `prefix`, `setExtra` (the rules of `updateItem` below; a refusal writes no item).
- `updateItem(id, input: UpdateItemInput!)`: the same fields, plus `addTags`/`removeTags`, `bodyMod`, `order`, `setExtra`/`unsetExtra`, `archived`, `ifMatch`. Only supplied fields change.
- `archived: true` moves the item file into `archive/`, `false` back to the store directory. It goes alone: any other field besides `ifMatch` is a `VALIDATION_ERROR`. The file is not rewritten, so `etag` and `updatedAt` stay the same, and no gate runs. An item that is already there is returned as it is. The move is refused with `VALIDATION_ERROR` when the status is not an archive status (only into the archive), a worktree holds a version of the item, the item was never saved, or the target file exists; a stale `ifMatch` answers `CONFLICT`. `updateItems` checks every move before the first one, so one refused move writes and moves nothing.
- Extra keys: `setExtra: [{key, value}]` writes string values and `unsetExtra: [key]` removes keys (a key the item lacks is ignored), in the same write as the other fields. An empty or reserved front matter key, a key in both lists, in `setExtra` also the key `<<`, a key with control characters, line breaks or a byte order mark or above 256 bytes and a key named twice, or a value above 65536 bytes is a `VALIDATION_ERROR` and nothing is written. The query `extraKeys { name count }` lists every extra key in use, archived items included, by count descending, then name. `updateItems` takes both fields and checks them before the first write.
- `updateItems(changes: [ItemChangeInput!]!)`: one `updateItem` per item, `ItemChangeInput` is `{id, input}` and the `input` carries its own `ifMatch`. Every change is checked before the first write: the item exists, its ID occurs once, the `ifMatch` matches, and the parent, type, link and status rules of `updateItem` hold. One refusal writes nothing, and no gate runs for the check; each change is judged as if the ones before it were written, so two crossing links that close a cycle, or a type change of a parent and of its child that the hierarchy forbids together, are refused at the check. Then the changes are written in order, each as an `updateItem` with its gate and its own `itemChanged` event. The call takes 1 to 5000 changes, else `VALIDATION_ERROR`. On failure `extensions.code` is the first failure's code, `extensions.failures` lists `{id, code, message}` (all refused changes after the check, the one failed write after a write; a move into or out of the archive that finds a file in its place also carries `takenPath`, that file relative to the items folder), `extensions.written` lists `{id, etag}` and `extensions.skipped` the IDs not written (all IDs as sent). When a change that carries the link removal of another change fails to write, its message says the link is still declared. Returns the written items in input order.
- `placeItem(id, position, anchorId, ifMatch: String!)`: moves an item among its siblings, the items with its parent and status, archived ones left out, in the default sort order. `position` is `FIRST`, `LAST`, `UP`, `DOWN`, `BEFORE` or `AFTER`; `BEFORE` and `AFTER` need `anchorId`, a sibling, else `VALIDATION_ERROR`. It writes only `order`. Usually one item is written. Siblings without an order that stand before the target get one too, so that they keep their place, and where two neighbours share a key as few following siblings as possible get new ones (neighbour writes): they are written first, each with its own `itemChanged` event, and the item last. Every write is checked as in `updateItems` before the first one, so a stale `ifMatch` (or a neighbour changed meanwhile) fails with `CONFLICT` and writes nothing, and the error carries the same extensions. An item whose order already holds it at the target, `UP` on the first and `DOWN` on the last are returned unchanged. An archived item is a `VALIDATION_ERROR`. `lif order` runs on it.
- `deleteItem(id, ifMatch)`: moves the item into the trash (see `restoreItem`) and removes incoming links in other items automatically. When another file carries the same ID, that file becomes the item at once: subscribers get an update instead of a deletion, and the links stay. An `ifMatch` that differs from the etag of the item file fails with `CONFLICT` before any file changes; with `require_if_match` set, a missing `ifMatch` is refused like an update.
- `restoreItem(id)`: brings a trashed item back with its attachments and the links whose linking item still exists. Returns `item` and `notRestoredLinks` (`from`, `kind`, `to`): links that could not come back because the linking item is gone, has another parent or cannot be written, and, with `to` set, links of the restored item itself that were dropped because the item they pointed at is gone (an item in the trash is not gone). Fails with `CONFLICT` when the ID or its path is in use again.
- `emptyTrash(before)`: removes trashed items for good, all of them or those deleted at or before `before`, and returns how many. The web UI sends the deletion time of the newest item it listed, so an item deleted after the list was made stays.
- `completeItem(id, summary, commit, ifMatch)`: sets the status `completed`, as `lif complete` does. A `summary` is appended under `## Summary of Changes`. A `commit` is a git ref in the project; the server writes its full SHA into the configured commit field and answers `VALIDATION_ERROR` when it does not resolve. A stale `ifMatch` answers `CONFLICT`, a status policy that is not met answers `POLICY_VIOLATION`; nothing is written in either case.
- `scrapItem(id, reason, ifMatch)`: sets the status `scrapped`, as `lif scrap` does. The `reason` is required and is appended under `## Reason for Scrapping`. `ifMatch` and the status policy behave as in `completeItem`.
- `setParent(id, parentId, ifMatch)`: checks the type hierarchy.
- `addBlocking`, `removeBlocking`, `addBlockedBy`, `removeBlockedBy`: each with `ifMatch`.
- `archiveItem(id)`: `updateItem` with `archived: true` without `ifMatch`; the same rules, an archive status among them.
- `setViews(views, home, ifMatch: String!)`: replaces the whole list of saved views and the home view. `ifMatch` is the `version` of `views`; a stale one fails with `CONFLICT` and changes nothing. A `home` that names a view this write deletes is cleared. Names are unique (case-insensitive) and at most 100 characters, IDs use letters, digits, `-` and `_` (at most 64), a query is at most 4096 bytes, and the list holds at most 200 views.

`bodyMod` edits the body in place: `replace: [{old, new}]` or `append`. It cannot be combined with `body`, and `tags` cannot be combined with `addTags` or `removeTags`.

`ifMatch` compares the ETag with the current file. If the item changed meanwhile, the call fails with a conflict. The item file is locked from the compare to the write, so of two simultaneous writers with the same ETag only one succeeds. A write without `ifMatch` is checked the same way against the item that it read: when another write changed the item meanwhile, the server reads it again and applies the change again, so neither write is lost; two writes that set the same field, such as `body` or `status`, still end with the later one winning. Gates run again with each new attempt, and after 21 attempts the write gives up with a conflict. A gate task that writes its own item, and another process that writes the item while a gate runs, also end in a conflict (see [hooks](../configuration/hooks/#running-hooks)). After a hook ran for the item, the result holds the item as the task left it. The `etag` field gives the current value. With `lif.require_if_match: true` the value is mandatory.

## Subscriptions

`progressChanged` and `integrityChanged` send what `progress` and `integrity` return: first the current value, then the new one after each change batch that alters it.

`itemChanged(includeInitial: Boolean = false, includeArchived: Boolean = false, onlyArchived: Boolean = false)` delivers `ItemChangeEvent { type, item, items, itemId }`. `type` is `INITIAL_SNAPSHOT`, `CREATED`, `UPDATED` or `DELETED`. A subscriber that is too slow also receives an `INITIAL_SNAPSHOT`. Items of the archive directory stay out of the snapshot and the events unless `includeArchived` is `true`; a subscriber that holds an item and sees it archived receives `DELETED` for it, and an item that comes back from the archive arrives as `CREATED`. With `onlyArchived: true` the snapshot and the events carry only the archived items and `includeArchived` is ignored: an item moved into the archive arrives as `CREATED`, a held item moved out as `DELETED`. Subscriptions run only over the WebSocket of `lif-serve`, not through `lif graphql`. The server group adds `worktreesChanged`, `agentSessionChanged`, `activeAgentStatuses`, `workspaceStatuses`. See [Live updates](../web-server/#live-updates).

## Examples

Real runs in a fresh store. IDs are shortened by the store prefix `f014j-`.

**Filter items (query)** with a variable:

```sh
lif graphql --json -v '{"s":["todo"]}' \
  'query($s:[String!]){ items(filter:{status:$s}) { id title status } }'
```

```json
{
  "items": [
    { "id": "f014j-dsdd", "title": "Via GraphQL", "status": "todo" }
  ]
}
```

**Create an item (mutation).** Without `status` the configured default is used (`todo` here):

```sh
lif graphql --json 'mutation { createItem(input:{title:"Via GraphQL", type:"task"}) { id status type } }'
```

```json
{
  "createItem": { "id": "f014j-dsdd", "status": "todo", "type": "task" }
}
```

**Change an item with variables (`-v`):**

```sh
lif graphql --json -v '{"id":"ix1n","s":"in-progress"}' \
  'mutation($id:ID!,$s:String){ updateItem(id:$id, input:{status:$s}) { id status } }'
```

```json
{
  "updateItem": { "id": "f014j-ix1n", "status": "in-progress" }
}
```

**Children of a container** (the example output has one epic with one child):

```sh
lif graphql --json '{ items(filter:{type:["epic"]}) { id children { id status } } }'
```

## Errors and validation

- In the CLI one error prints as `Error: graphql: <message>`; several print as `graphql errors:` with an indented list. The exit code is 1.
- Over HTTP the response has `errors[0].message` and `data: null`.
- A write that fails with an ETag conflict, a status policy, a blocking gate or a validation error also has `errors[0].extensions.code`: `CONFLICT`, `POLICY_VIOLATION`, `VALIDATION_ERROR` or `PARTIAL_WRITE`, the codes of `--json`. A blocking gate adds `extensions.hook` (name of the gate), `extensions.itemId` and `extensions.output` (the first 8 KiB of the gate output). `PARTIAL_WRITE` means the write is done and a later step failed: the removal of a link from another item's file, the rename to the new title, or the move of the attachments of a deleted item. Do not repeat the call. A single mutation adds `extensions.written` `[{id, etag}]` with the new ETag; `deleteItem` has none, its item is in the trash. Other errors have no `extensions`.
- `updateItem` has no input for extra front-matter keys, so a hook that watches an extra key (`changed: [target]`) never fires from the web UI or GraphQL. The schema has no query or mutation for tasks, hooks or trust state.
- Write validation is the same as in the CLI: title not empty, without control characters (NUL, newline, escape), and at most 1000 characters, body at most 1 MiB, tags match the tag pattern, `body` and `bodyMod` exclusive. Type, status and priority names are checked against the configured tables for the supplied fields.
- Links are removed on both sides. `removeBlocking`, `removeBlockedBy` and `updateItem` with `removeBlocking` or `removeBlockedBy` remove the link from the item's file under `ifMatch`, and then from the other item's file when that declares it (a link can sit in either file, or in both). A failed write of the first item leaves the other file alone. If the edit of the other file fails after the first item was written, the item counts as written (it is in `written`) and the error has `extensions.code` `PARTIAL_WRITE`; a target that is a short ID of several items is refused before the first write, unless the item's list holds it as written; a crash between the two writes leaves the link declared in the other file, and removing it again finishes the job. In `updateItems`, when the other item has a change in the same call, the removal runs inside that change and the item is written once, with its own `ifMatch`; otherwise the other file is edited with its current etag and the item is not listed in `written`. The same holds for `lif update --remove-blocking` and `--remove-blocked-by`.
- Adding a link that one of the two items declares already: `addBlockedBy` and `addBlocking` fail with `VALIDATION_ERROR` "A already blocks B" and write nothing; the text ends in "(Waves hides this link)" when the Waves board does not draw it. `updateItem` and `updateItems` fail with "A already blocks B", without the Waves note, only when the other item's file declares the link; a link the item's own file declares is a no-op there, so one change of several items may name it.
- The query `types` gives each type `childTypes`: the types it may hold, in config order; an empty list means it can have no children.
- The query `statuses` gives the status that `completeItem` or `scrapItem` sets as `closedBy` (`COMPLETE`, `SCRAP`); all others have `null`.
- Parent rules apply on `createItem` (with `parent`), `setParent` and `updateItem` with `parent` or a changed `type`: the `parents` list or rank rule, and the cycle check, as in [Configuration](../configuration/types-and-statuses/#types-ranks-and-hierarchy-rules).

```text
Error: graphql: invalid title: must not be empty
Error: graphql: task items can only have milestone, epic, or feature as parent, not task
```

- A request that changes state from a disallowed origin, a WebSocket upgrade included, gets 403 `origin "…" is not allowed`. On loopback a request with a disallowed `Host` gets 403 `host "…" is not allowed` ([Web server](../web-server/#network-and-cors)).

## Known gaps

- `createItem` without `status` sets the default status since 0.14. `lif promote` goes through the same path.
- A search in a nested field is ignored (see [Search syntax](../search-syntax/)); `AND`/`OR`/`NOT` in `search` are not operators.

## Schema (SDL)

The full schema is about 1270 lines. Print it with `lif graphql --schema`. It is generated from `internal/graph/schema.graphqls`; developers regenerate code with `just gqlgen`.
