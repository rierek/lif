package itemcore

import (
	"errors"
	"fmt"

	"github.com/rierek/lif/internal/search"
	"github.com/rierek/lif/pkg/item"
)

// indexBuild is one build of the search index. done closes once idx or err is set.
type indexBuild struct {
	done chan struct{}
	idx  *search.Index
	err  error
}

var errIndexClosed = errors.New("search index closed while it was built")

// BuildSearchIndex builds the search index unless it is there. A long-running
// process calls it after Load, so that no search has to wait for the build.
func (c *Core) BuildSearchIndex() error {
	_, err := c.ensureSearchIndex()
	return err
}

// ensureSearchIndex returns the private in-memory search index and builds it on
// the first use. The index lives for the lifetime of this Core; nothing is
// persisted. It is built outside c.mu from copies of the items, so reads and
// writes go on meanwhile; what they changed is brought in under the lock before
// the index is used. Only one build runs at a time: further callers wait for it
// and share its result. A failed build leaves no trace, the next caller tries
// again. Must be called without the lock held.
func (c *Core) ensureSearchIndex() (*search.Index, error) {
	c.mu.Lock()
	if idx := c.searchIndex; idx != nil {
		c.mu.Unlock()
		return idx, nil
	}
	if build := c.indexBuild; build != nil {
		c.mu.Unlock()
		<-build.done
		return build.idx, build.err
	}
	build := &indexBuild{done: make(chan struct{})}
	c.indexBuild = build
	// Copies: the store changes its items in place.
	items := make([]*item.Item, 0, len(c.items))
	for _, b := range c.items {
		items = append(items, b.Clone())
	}
	newIndex := c.newSearchIndex
	c.mu.Unlock()

	if newIndex == nil {
		newIndex = search.NewIndex
	}
	idx, err := newIndex()
	if err == nil {
		err = idx.Sync(items)
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	defer close(build.done)
	switch {
	case c.indexBuild != build: // Close came in between
		err = errIndexClosed
	case err == nil:
		// Only what changed since the copies were taken is indexed again.
		err = idx.Sync(c.allItemsLocked())
	}
	if c.indexBuild == build {
		c.indexBuild = nil
	}
	if err != nil {
		if idx != nil {
			_ = idx.Close()
		}
		build.err = fmt.Errorf("building search index: %w", err)
		return nil, build.err
	}
	c.searchIndex, build.idx = idx, idx
	return idx, nil
}
