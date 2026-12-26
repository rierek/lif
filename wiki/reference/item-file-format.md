---
title: "Item file format"
description: "Structure of an item file: Markdown with YAML front matter."
---

Canonical description of the data model. Hierarchy and status rules: [Configuration](../configuration/).

## What an item file is

An item is stored as one Markdown file. **Liff** (plural **Liffs**) is short for "Lif file": the file that stores an item. Field names, commands, JSON and GraphQL keep the word `item`.

- Layout: `---`, YAML front matter, `---`, Markdown body.
- A UTF-8 byte order mark (BOM) in front of the first `---` is ignored on read. Lif never writes one.
- The first front matter line is a YAML comment `# <id>`. Lif writes it when the ID is known. It is a record, not the ID: `lif check` compares it with the ID from the file name. A comment counts as a record only when it is one word that starts with the project prefix or that some item links to; a note such as `# WIP` is ignored.
- ID and slug are not front matter fields. Lif derives them from the file name. A file renamed by hand therefore changes the ID and breaks every link to the old one.

## File name and ID

- File name: `<id>--<slug>.md` (double hyphen). Without a slug: `<id>.md`. If the ID contains `-` or `.` and there is no slug, the name is `<id>--.md`.
- ID: the configured `prefix` plus a random suffix of `id_length` characters (default 4) from `0-9a-z`. IDs that contain blocked words are regenerated.
- Slug: title in lower case, spaces and underscores to `-`, only letters, digits and `-`, collapsed, at most 50 bytes. A title change regenerates a slug that came from the title; a slug set by hand stays.
- Prefix on `lif create --prefix`: starts with a letter, only letters, digits and single hyphens.
- Accepted on read: `id--slug.md`, `id.slug.md`, legacy `id-slug.md` and `id.md`.
- Rename a slug, an ID or the project prefix with [`lif rename`](../commands/lif-rename/), which also rewrites the links. A rename by hand is reported by `lif check` (since 0.15).

## Front matter fields

Lif writes the fields in this order.

| Field | Type | Default | Validation |
|---|---|---|---|
| `title` | string | `Untitled` on `lif create` without a title | Required, not empty, no control characters (NUL, newline, escape), at most 1000 characters on write. |
| `status` | string | `todo` | A name from the status table. |
| `type` | string | `task` | A name from the type table. Empty becomes `task` on load. |
| `priority` | string | none written | A name from the priority table. Empty counts as `normal`. |
| `tags` | list | empty | Each tag lower case, trimmed, pattern `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`. |
| `created_at`, `updated_at` | RFC 3339, UTC, seconds | now | If missing on load: the other field, else the file modification time. |
| `order` | string | none | Fractional index in base62, last digit never `0`. Written by `lif order` and GraphQL `placeItem` (which also write siblings: one without a key that stands before the target gets one, and where two neighbours share a key the following ones get new keys), `lif create --order`, GraphQL `updateItem(order)`. An update that gives the item a new parent writes it without `order`, unless that update sets one: the key belonged to the old siblings. |
| `parent` | ID | none | At most one. |
| `blocking`, `blocked_by` | list of IDs | empty | See [Relationships](#relationships). |

## Allowed values and defaults

| Table | Values (sort order) |
|---|---|
| Status | `in-progress`, `todo`, `draft`, `completed`, `scrapped`. Archive statuses: `completed`, `scrapped`. |
| Type (rank) | `milestone` (1), `epic` (2), `feature` (3), `bug` (4), `task` (4) |
| Priority | `critical`, `high`, `normal`, `low`, `deferred` (highest urgency first) |

Defaults: status `todo`, type `task`, no priority written. Custom entries and the hierarchy rules: [Configuration](../configuration/types-and-statuses/#statuses-types-and-priorities). Lif checks the values against the tables when it writes (CLI, GraphQL). `update` checks only the fields it sets.

## Relationships

- `parent`: a single parent. On write, the parent rule (`parents` list or rank rule) applies ([Configuration](../configuration/types-and-statuses/#types-ranks-and-hierarchy-rules)).
- `blocking` and `blocked_by`: two separate lists. A link is stored only in the file of the item you changed; the other side is not written. On read, Lif merges both directions. `lif check` does not report a difference between the two sides.
- `lif delete` moves the item to the trash and removes incoming references (`parent`, `blocking`, `blocked_by`) from other files. `lif trash restore` re-adds them as far as the linking item still exists.

Meaning of blocked and ready: [Dependencies](../../features/dependencies/). Commands: [`lif next`](../commands/lif-next/), [`lif list`](../commands/lif-list/), [`lif graph`](../commands/lif-graph/).

## Extra keys

Every other front matter key is kept and written after the fields above, in the order of the file; new keys follow, sorted by name. A write leaves the text of an extra key alone unless it changes the value: `ver: 1.10  # note` stays as it is, with its quotes, comments and line breaks, and so do the comment lines above the key. A value that Lif cannot copy on its own, such as an alias of an anchor under a key that is gone or a value in a front matter that is indented or on one line, is written out: the value stays, its text does not. A comment at the end of the front matter stays at the end. The reserved keys are `title`, `status`, `type`, `priority`, `tags`, `created_at`, `updated_at`, `order`, `parent`, `blocking`, `blocked_by`; `--set` and `--unset` reject them. `--set` also rejects the key `<<`, keys with control characters, line breaks or a byte order mark, and keys over 256 bytes.

A new or changed multi-line value is written as a readable block. Lif quotes it only when a block would not read back unchanged.

`summary:` is an ordinary extra key with no special handling. `lif list --where key=value` filters on it; repeat the flag for AND. Extra keys are not searchable ([Search syntax](../search-syntax/)). `require_fields_on` and `commit_field` use extra keys: [Configuration](../configuration/types-and-statuses/#status-dependent-required-fields).

An extra key must not hold `.nan`, `.inf` or `-.inf`, alone or inside a list or map: JSON cannot carry them. Loading stops with `loading <path>: parsing front matter: key "<key>" holds NaN: ...`. Quote the value (`".nan"`) to keep it as text.

## Body

- The body is the Markdown after the front matter. The line break that ends the last line is not part of it; blank lines at the end are kept. At most 1 MiB on write.
- The ETag is a hash of the file bytes. It supports optimistic locking with `--if-match` and GraphQL `ifMatch`. `require_if_match: true` makes it mandatory. Since 0.15 the update holds a lock on the item file from the check to the write, so two simultaneous writers with the same ETag cannot both succeed. A writer that finds the file renamed (a title change renames it), replaced or deleted by the other one gets the same conflict, `etag mismatch: provided <etag>, but the item file was renamed, replaced or deleted by another process`. On a file system without working file locks (some NFS or FUSE mounts) an update with `--if-match` fails with a locking error.
- `lif complete --summary` appends a section `## Summary of Changes`. `lif scrap --reason` appends `## Reason for Scrapping`.

## Where files live

- The store directory is `.lif/` next to `.lif.yml`. A legacy `.beans/` is used if it exists. `lif.path` overrides both.
- New items go flat into the store root.
- On load Lif reads all `*.md` files recursively. It skips directories with a leading dot, `attachments/` and the lock files `.#<name>.md` of Emacs. `archive/` is loaded: archived items stay addressable.
- `views.yml` holds the saved views of the web UI. Lif-serve writes it as a whole; the item loader skips it. `query` is the view part of the items URL, stored as the web UI writes it. `home` is optional: the view the web UI opens with, else it opens its Start page. Without the file the web UI shows the starter views Ready, In progress, To review and Roadmap (a status view only when its status is configured); after the first write an empty list stays empty.
  - `id`: letters, digits, `-` and `_`, at most 64 characters, unique.
  - `name`: not empty, at most 100 characters, unique without regard to case.
  - `query`: at most 4096 bytes. The file holds at most 200 views.
  - A broken file, a second YAML document or a file over 1 MiB is an error, and Lif never overwrites it. A key Lif does not know is ignored when read, but Lif refuses to write over the file, so the key is not lost.
  - A write replaces the whole file: comments you add by hand are lost.

  ```yaml
  home: wip
  views:
      - id: wip
        name: WIP
        query: f.status=in-progress&sort=-updated
  ```

- `attachments/<item-id>/` holds attachments per item. `lif init` writes `<store>/.gitignore` with `.conversations/`.
- An unreadable `.md` file, also a link that leads nowhere, stops loading with `loading <path>: ...`. Only `lif-serve` starts all the same: it serves the other items, reports the file as `unreadable-file` and refuses a write to its item until the file can be read.

## Editing by hand

Editing files by hand is allowed. Lif loads and reloads without validating hierarchy, status or priority. `lif check` finds many problems afterwards (since 0.14).

| `lif check` finds | `lif check` does not find |
|---|---|
| Unknown type | Front matter syntax errors beyond loading |
| Unknown status or priority | |
| Duplicate IDs | |
| Invalid tags | |
| File name that gives another ID than the file records in `# <id>` (a hand rename, since 0.15) | |
| Parent of a type the type table does not allow | |
| Broken links, self-references, cycles | |
| Missing required fields (warning), unknown commit SHAs (warning) | |
| Orphaned `attachments/<id>` | |

Example, status `bogus` written by hand:

```text
✗ item <id> carries unknown status 'bogus'
1 issue found
```

Example, a file renamed by hand from `ex-zyo0--write-docs.md` to `ex-new1--write-docs.md`, with the item `ex-3ip9` blocked by `ex-zyo0`:

```text
✗ item ex-new1: file name ex-new1--write-docs.md gives ID ex-new1 but the file records ID ex-zyo0 (renamed by hand? rename it back; lif rename changes an ID together with its links); links to ex-zyo0 dangle: ex-3ip9 blocked_by
✗ ex-3ip9: broken link blocked_by:ex-zyo0
2 issues found
```

Do not remove that link by hand or with `lif check --fix`: `--fix` keeps it and prints `kept broken link blocked_by:ex-zyo0`. Rename the file back, or run `lif rename ex-new1 ex-zyo0`, and the link works again.

:::caution
Of several files with one ID only the last in path order is shown. `lif delete` moves that file to the trash and shows another one at once; links and attachments stay with the ID. The delete is refused when no other file with the ID can be read. A parse error stops loading. Run `lif check` after hand edits.
:::

## Legacy names

| Old | New |
|---|---|
| `.beans/` | `.lif/` |
| `.beans.yml` | `.lif.yml` |
| config key `beans:` | `lif:` |
| file name `id-slug.md` | still read |

Lif reads old names in place and never renames them by itself. `lif check` lists them under "Legacy names"; they never count as a finding. In JSON the fields `bean_id` and `bean_issues` are now `item_id` and `item_issues`.

## Annotated example

A file made with `lif create "Write notes" -t task --parent <epic> -p high --tag docs`:

```markdown
---
# f014j-ix1n                      # ID comment, derived from the file name
title: Write notes                # required
status: todo                      # from the status table
type: task                        # from the type table
priority: high
tags:
    - docs                        # lower case, hyphenated
created_at: 2026-10-14T18:54:05Z  # UTC
updated_at: 2026-10-14T18:54:05Z
parent: f014j-uzgy                # one parent, rank must be higher
---

Body in Markdown.
```

(The trailing `#` comments were added for this page; the body line too.) File name: `f014j-ix1n--write-notes.md`. The same item from `lif show f014j-ix1n --json`; see [JSON output](../json-output/):

```json
{
  "id": "f014j-ix1n",
  "slug": "write-notes",
  "path": "f014j-ix1n--write-notes.md",
  "title": "Write notes",
  "status": "todo",
  "type": "task",
  "priority": "high",
  "tags": ["docs"],
  "created_at": "2026-10-14T18:54:05Z",
  "updated_at": "2026-10-14T18:54:05Z",
  "parent": "f014j-uzgy",
  "etag": "3c75a4149f169b2a"
}
```
