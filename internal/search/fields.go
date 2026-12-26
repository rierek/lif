package search

import (
	"fmt"
	"iter"
	"reflect"
	"strconv"
	"time"

	"github.com/blevesearch/bleve/v2/analysis"
	"github.com/blevesearch/bleve/v2/search/query"
	"github.com/rierek/lif/pkg/item"
)

// Fields are the places of an item a search looks in. The zero value is the
// default: title, ID, file name and body, as the query string syntax sees them.
type Fields uint8

const (
	// Title is the title, the ID and the file name.
	Title Fields = 1 << iota
	Body
	// Meta is the tags and the names and values of the extra fields.
	Meta
)

// Normalize returns the zero value for the default places named one by one,
// so that both spellings search, and group, alike.
func (f Fields) Normalize() Fields {
	if f == Title|Body {
		return 0
	}
	return f
}

// indexed returns the index fields behind f.
func (f Fields) indexed() []string {
	var names []string
	if f&Title != 0 {
		names = append(names, "title", "id", "slug")
	}
	if f&Body != 0 {
		names = append(names, "body")
	}
	if f&Meta != 0 {
		names = append(names, "meta")
	}
	return names
}

// inFields asks every part of q that names no field in each of fields, joined
// with "or". A part that names its field keeps it, and so does a part without a
// word for analyzer (a stop word): bleve drops it from a conjunction only as
// long as it is not wrapped. q is changed in place.
func inFields(q query.Query, fields []string, analyzer analysis.Analyzer) query.Query {
	switch t := q.(type) {
	case *query.BooleanQuery:
		t.Must, t.Should, t.MustNot = inFields(t.Must, fields, analyzer), inFields(t.Should, fields, analyzer), inFields(t.MustNot, fields, analyzer)
	case *query.ConjunctionQuery:
		for i, part := range t.Conjuncts {
			t.Conjuncts[i] = inFields(part, fields, analyzer)
		}
	case *query.DisjunctionQuery:
		for i, part := range t.Disjuncts {
			t.Disjuncts[i] = inFields(part, fields, analyzer)
		}
	case query.FieldableQuery:
		if t.Field() != "" || noWord(t, analyzer) {
			break
		}
		each := make([]query.Query, len(fields))
		for i, field := range fields {
			// A shallow copy of whatever kind of part it is.
			part := reflect.New(reflect.TypeOf(t).Elem())
			part.Elem().Set(reflect.ValueOf(t).Elem())
			asked := part.Interface().(query.FieldableQuery)
			asked.SetField(field)
			each[i] = asked
		}
		return query.NewDisjunctionQuery(each)
	}
	return q
}

// noWord reports a term or phrase that analyzer leaves nothing of.
func noWord(q query.Query, analyzer analysis.Analyzer) bool {
	var text string
	switch t := q.(type) {
	case *query.MatchQuery:
		text = t.Match
	case *query.MatchPhraseQuery:
		text = t.MatchPhrase
	default:
		return false
	}
	return len(analyzer.Analyze([]byte(text))) == 0
}

// metaTexts yields the tags of b and the names and values of its extra fields,
// lists and nested values included.
func metaTexts(b *item.Item) iter.Seq[string] {
	return func(yield func(string) bool) {
		for _, tag := range b.Tags {
			if !yield(tag) {
				return
			}
		}
		yieldValue(b.Extra, yield)
	}
}

func yieldValue(v any, yield func(string) bool) bool {
	switch t := v.(type) {
	case nil:
		return true
	case string:
		return yield(t)
	case map[string]any:
		for name, value := range t {
			if !yield(name) || !yieldValue(value, yield) {
				return false
			}
		}
		return true
	case []any:
		for _, value := range t {
			if !yieldValue(value, yield) {
				return false
			}
		}
		return true
	case []map[string]any: // a TOML array of tables
		for _, value := range t {
			if !yieldValue(value, yield) {
				return false
			}
		}
		return true
	case float64: // without an exponent; the written form (1.50) is not kept
		return yield(strconv.FormatFloat(t, 'f', -1, 64))
	case time.Time: // a day is written without a time
		if t.Equal(t.Truncate(24 * time.Hour)) {
			return yield(t.Format(time.DateOnly))
		}
		return yield(t.Format(time.RFC3339))
	default:
		return yield(fmt.Sprint(t))
	}
}
