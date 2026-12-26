package main

import (
	"strings"
	"testing"
)

// The server builds the search index after the load, not on the first search.
func TestServerBuildsTheSearchIndexAtStart(t *testing.T) {
	s := startServer(t, nil)
	s.until("the search index is built without a search", func() bool {
		return strings.Contains(s.log.String(), "[lif] search index built in ")
	})
}
