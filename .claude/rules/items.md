---
paths:
  - "pkg/item/**"
  - "pkg/itemcore/**"
  - "pkg/itemgraph/**"
  - "internal/graph/**"
  - "internal/commands/**"
---

# Item Data Model

## Sorting Consistency

Item sorting must be consistent across the entire system. All places that order items use `Config.Sorter()` (`pkg/config`), which builds the one `item.Sorter` of `pkg/item/sort_keys.go`: key `SortDefault` for the siblings of one parent, `SortDefaultFlat` for lists across parents. The web UI mirrors this in `frontend-next/src/lib/order.ts`. If you change the sort order, update both and `pkg/item/testdata/order-fixture.json`, which the tests of both read.

The default order is: status → manual order (fractional index) → priority → type → title (case-insensitive), then ID. Lists across parents (`item.SortDefaultFlat`) leave the manual order out. An item without a priority counts as `normal`.

## Relationship Validation

When modifying item relationships (parent, blocking, blocked-by):

- Always check for **cycles** using `Core.DetectCycle()` before adding a relationship
- Validate **type hierarchy** for parent relationships (e.g., a task can't be parent of a milestone)
- Normalize short IDs to full IDs via `Core.NormalizeID()` before storing
- Use the `itemgraph.CoreResolver` methods (`SetParent`, `AddBlocking`, etc., in `pkg/itemgraph/mutations.go`) — don't inline this logic

## ETag Concurrency Control

Items use content-hash ETags for optimistic concurrency:

- `item.ETag()` computes a hash of the item's content
- The `ifMatch` parameter on mutations validates the caller has seen the latest version
- `require_if_match` in config can make ETags mandatory for all mutations
- The web UI sends `ifMatch` with every write to an existing item; in the CLI it is `lif update --if-match`

## Dirty Items

`itemcore.Core` tracks items modified at runtime but not yet written to disk:

- `dirty` map in Core tracks which item IDs have unsaved changes
- Worktree item changes use `WithPersist(false)` — they're runtime-only until the PR merges to main
- The `saveDirtyItems` and `saveItem` mutations allow explicit persistence
- The `hasDirtyItems` query says whether such changes exist; it and the two mutations are API only, the web UI does not use them
