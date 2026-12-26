package item

import (
	"reflect"
	"strings"
	"testing"
)

func TestRenderParseKeepsEveryString(t *testing.T) {
	values := []string{
		"intro\n---\nmore", "a\n---\nstatus: done", "\ta\nb", "\n\n", "\n", " lead\nnext", "trail \n",
		"a\r\nb", "a\rb", "a\u2028b", "a\u2029b", "a\u0085b", "...", "a\n...\nb", "---", "  padded  ",
		"\ttab", "<<", "\xff\n", strings.Repeat("word ", 40) + "---",
	}
	for _, v := range values {
		extra := map[string]any{
			"value": v,
			"list":  []any{v, "plain"},
			"map":   map[string]any{v: v, "nested": []any{map[string]any{"k": v}}},
			v:       "as key",
			"zz":    "after",
		}
		in := &Item{ID: "x-1", Title: v, Status: "todo", Tags: []string{v}, Order: v, Body: "body", Extra: extra}
		content, err := in.Render()
		if err != nil {
			t.Errorf("%q: render: %v", v, err)
			continue
		}
		out, err := Parse(strings.NewReader(string(content)))
		if err != nil {
			t.Errorf("%q: parse: %v\n%s", v, err, content)
			continue
		}
		if out.Title != v || out.Status != "todo" || !reflect.DeepEqual(out.Tags, in.Tags) || out.Order != v ||
			out.Body != "body" || !reflect.DeepEqual(out.Extra, extra) {
			t.Errorf("%q: read back title %q body %q extra %q\n%s", v, out.Title, out.Body, out.Extra, content)
		}
	}
}

func TestValidateExtraKey(t *testing.T) {
	for _, key := range []string{"<<", "a\nb", "a\tb", "a\x00", "a\u2028", "a\u2029", "\ufeffa", strings.Repeat("k", MaxExtraKeyBytes+1)} {
		if ValidateExtraKey(key) == nil {
			t.Errorf("ValidateExtraKey(%q) = nil, want an error", key)
		}
	}
	for _, key := range []string{"owner", "a b", "ümlaut", "a<<", strings.Repeat("k", MaxExtraKeyBytes)} {
		if err := ValidateExtraKey(key); err != nil {
			t.Errorf("ValidateExtraKey(%q) = %v", key, err)
		}
	}
}
