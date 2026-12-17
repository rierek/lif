### Where the trash lives

The trash is the folder `.trash/` of the store. Each deleted item has a folder `.trash/<id>/` with the item file, its `attachments/` folder and a `trash.json` that records the deletion time, the old path and the links the delete removed. A `.gitignore` with `*` keeps git out of it. Load, watch, search and `lif check` skip the folder, and no new item takes the ID of a trashed one.

The text of a deleted item stays on disk until `lif trash empty` removes it.

`lif trash empty <id>` removes one item for good, also a leftover folder in `.trash/` that has no record and only holds its ID back. `lif trash empty` without an ID removes what the trash held when the command started.

Lif uses `.trash/` only when it is a real folder: a link or a file of that name is refused, so a cloned store cannot point the trash out of the store.
