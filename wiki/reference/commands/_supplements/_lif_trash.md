### Where the trash lives

The trash is the folder `.trash/` of the store. Each deleted item has a folder `.trash/<id>/` with the item file, its `attachments/` folder and a `trash.json` that records the deletion time, the old path and the links the delete removed. A `.gitignore` with `*` keeps git out of it. Load, watch, search and `lif check` skip the folder, and no new item takes the ID of a trashed one.

The text of a deleted item stays on disk until `lif trash empty` removes it.
