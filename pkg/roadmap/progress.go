package roadmap

import (
	"slices"
	"strings"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// The one rule for progress numbers, shared by lif progress, lif milestones and
// the API:
//
//   - A container counts every item below it, at any depth, and not itself.
//   - A container of a type with roadmap: false below it is left out together
//     with its subtree. The named root itself may be of such a type.
//   - total is every counted item that is not scrapped; completed is every
//     counted item in an archive status other than scrapped.
//   - percent is rounded down, so it reads 100 only when nothing is left.

// Progress is the completion of the work below one item.
type Progress struct {
	ID        string
	Completed int
	Total     int
}

// Percent is Completed of Total in percent, rounded down.
func (p Progress) Percent() int { return Percent(p.Completed, p.Total) }

// Percent is completed of total in percent, rounded down; 0 of 0 is 0.
func Percent(completed, total int) int {
	if total == 0 {
		return 0
	}
	return completed * 100 / total
}

// Below returns the items that count for the progress of id, given the
// ChildrenIndex of the store. A parent cycle, possible only by editing files by
// hand, ends the walk instead of repeating it.
func Below(cfg *config.Config, id string, children map[string][]*item.Item) []*item.Item {
	var out []*item.Item
	seen := map[string]bool{id: true}
	queue := slices.Clone(children[id])
	for i := 0; i < len(queue); i++ {
		b := queue[i]
		if seen[b.ID] || (IsContainerRank(cfg, b) && !cfg.IsRoadmapType(b.Type)) {
			continue
		}
		seen[b.ID] = true
		out = append(out, b)
		queue = append(queue, children[b.ID]...)
	}
	return out
}

// Tally counts the completed and the total of items.
func Tally(cfg *config.Config, items []*item.Item) (completed, total int) {
	for _, b := range items {
		if b.Status == config.StatusScrapped {
			continue
		}
		total++
		if cfg.IsArchiveStatus(b.Status) {
			completed++
		}
	}
	return completed, total
}

// ContainerProgress returns the progress of every item that holds work, sorted
// by ID: each item of a container type, with or without content, and each other
// item that has children.
func ContainerProgress(cfg *config.Config, items []*item.Item) []*Progress {
	children := ChildrenIndex(items)
	out := []*Progress{}
	for _, b := range items {
		if !IsContainerRank(cfg, b) && len(children[b.ID]) == 0 {
			continue
		}
		p := &Progress{ID: b.ID}
		p.Completed, p.Total = Tally(cfg, Below(cfg, b.ID, children))
		out = append(out, p)
	}
	slices.SortFunc(out, func(a, b *Progress) int { return strings.Compare(a.ID, b.ID) })
	return out
}
