package item

import (
	"math/rand/v2"
	"reflect"
	"strings"
	"testing"
)

// A block a person wrote stays a block: no diff noise after a write by lif.
func TestRenderKeepsAnOrdinaryBlock(t *testing.T) {
	const file = `---
# x-1
title: One
status: todo
list:
    - |-
      a: b
      # c
notes: |
    First line.

    - a point -- with --- dashes
      indented
spaced: |4
      indented
    next
---

Body.
`
	b, err := Parse(strings.NewReader(file))
	if err != nil {
		t.Fatal(err)
	}
	b.ID = "x-1"
	content, err := b.Render()
	if err != nil {
		t.Fatal(err)
	}
	if string(content) != file {
		t.Errorf("Render() =\n%s\nwant\n%s", content, file)
	}
}

func TestRenderParseKeepsRandomStrings(t *testing.T) {
	alphabet := []string{"\t", " ", "\n", "-", "-", "-", "#", ":", "'", `"`, ".", "a", "b"}
	r := rand.New(rand.NewPCG(1, 2))
	random := func() string {
		var s strings.Builder
		for range r.IntN(12) {
			s.WriteString(alphabet[r.IntN(len(alphabet))])
		}
		return s.String()
	}
	failed := 0
	for range 20000 {
		v, k := random(), "k"+random()
		extra := map[string]any{
			"value": v,
			"list":  []any{v, []any{v}},
			"map":   map[string]any{k: v, "deep": []any{map[string]any{"x": v}}},
			k:       v,
			"zz":    "after",
		}
		content, err := (&Item{Title: v, Status: "todo", Extra: extra}).Render()
		if err == nil {
			var out *Item
			if out, err = Parse(strings.NewReader(string(content))); err == nil &&
				out.Title == v && out.Status == "todo" && out.Body == "" && reflect.DeepEqual(out.Extra, extra) {
				continue
			}
		}
		t.Errorf("value %q key %q: err %v\n%s", v, k, err, content)
		if failed++; failed == 5 {
			t.FailNow()
		}
	}
}
