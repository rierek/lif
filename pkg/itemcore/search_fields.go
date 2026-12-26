package itemcore

import "github.com/rierek/lif/internal/search"

// SearchFields are the places SearchIn looks in; the zero value is the places
// Search looks in.
type SearchFields = search.Fields

const (
	SearchTitle = search.Title
	SearchBody  = search.Body
	SearchMeta  = search.Meta
)
