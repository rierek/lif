package search

import (
	"regexp"
	"strings"
	"sync"

	"github.com/rierek/lif/pkg/item"
)

// LocalMatcher returns the substring rule shared by the CLI (Core.Search) and
// the TUI filter: an item matches when the query occurs, case-insensitively,
// anywhere in its title or ID. `*` stands for any run of characters, `?` for
// exactly one. Bleve covers whole-word, phrase, field and fuzzy queries; this
// rule is unioned with it so partial words ("team" in "Teams") and wildcards
// with capitals ("Bei*") find items too. An empty query matches nothing.
func LocalMatcher(query string) func(*item.Item) bool {
	return fieldMatcher(query, func(b *item.Item) string { return b.Title }, func(b *item.Item) string { return b.ID })
}

// BodyMatcher applies LocalMatcher's rule (case-insensitive substring, `*`/`?`
// wildcards, empty query matches nothing) to the item body.
func BodyMatcher(query string) func(*item.Item) bool {
	return fieldMatcher(query, func(b *item.Item) string { return b.Body })
}

// Matcher is the substring rule of a search in the places in: LocalMatcher for
// the title, and the same rule over tags and extra fields for Meta. The body
// has none. A query that starts with an exclusion (-word) gets no rule over
// Meta, which would bring back what it excludes: tags are often hyphenated.
func Matcher(query string, in Fields) func(*item.Item) bool {
	if in == 0 {
		return LocalMatcher(query)
	}
	title := func(*item.Item) bool { return false }
	if in&Title != 0 {
		title = LocalMatcher(query)
	}
	if in&Meta == 0 || strings.HasPrefix(strings.TrimSpace(query), "-") {
		return title
	}
	match := stringMatcher(query)
	return func(b *item.Item) bool {
		if title(b) {
			return true
		}
		for text := range metaTexts(b) {
			if match(text) {
				return true
			}
		}
		return false
	}
}

func fieldMatcher(query string, fields ...func(*item.Item) string) func(*item.Item) bool {
	match := stringMatcher(query)
	return func(b *item.Item) bool {
		for _, f := range fields {
			if match(f(b)) {
				return true
			}
		}
		return false
	}
}

// stringMatcher is the rule itself, on one text.
func stringMatcher(query string) func(string) bool {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return func(string) bool { return false }
	}
	if !strings.ContainsAny(q, "*?") {
		return func(s string) bool { return strings.Contains(strings.ToLower(s), q) }
	}
	return globRegexp(q).MatchString
}

// globCache keeps the last compiled pattern: the TUI asks once per item per
// render with the same query.
var globCache struct {
	sync.Mutex
	q  string
	re *regexp.Regexp
}

func globRegexp(q string) *regexp.Regexp {
	globCache.Lock()
	defer globCache.Unlock()
	if globCache.re != nil && globCache.q == q {
		return globCache.re
	}
	var sb strings.Builder
	sb.WriteString("(?is)") // case-insensitive, `.` also matches newline
	for _, r := range q {
		switch r {
		case '*':
			sb.WriteString(".*")
		case '?':
			sb.WriteString(".")
		default:
			sb.WriteString(regexp.QuoteMeta(string(r)))
		}
	}
	globCache.q, globCache.re = q, regexp.MustCompile(sb.String())
	return globCache.re
}
