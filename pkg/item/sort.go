package item

// SortByStatusPriorityAndType sorts items in the default order of Sorter (SortDefault).
// Unrecognized statuses, priorities, and types are sorted last within their category.
// Items without priority are treated as "normal" priority for sorting purposes.
func SortByStatusPriorityAndType(items []*Item, statusNames, priorityNames, typeNames []string) {
	NewSorter(statusNames, priorityNames, typeNames, "normal").Sort(items, SortDefault, false)
}
