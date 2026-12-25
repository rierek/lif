package item

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
)

// awkwardExtras is what a hand-written front matter can hold and a decoder does
// not give back: each entry is the source of one key, comments included.
var awkwardExtras = []string{
	"ver: 1.10\n",
	"num: 007\n",
	"flag: yes # note\n",
	"single: 'it''s'   # two   blanks\n",
	"double: \"a\\tb\"\n",
	"day: 2026-01-02\n",
	"at: 2026-01-02T03:04:05+02:00\n",
	"exp: 1e3\n",
	"whole: 1.0\n",
	"hex: 0x1F\n",
	"nested:\n  b: 1.10\n  a: {x: 007}\n",
	"flow: [1.10, yes,   'q']\n",
	"long_flow: [\n  a, # first\n  b,\n]\n",
	"# about the list\n# in two lines\nlist:\n- 1.10\n# inside\n- no\n",
	"block: |\n  a\n\n  # no comment\n  b\n",
	"kept: |+\n  a\n\n\n",
	"folded: >-\n  a\n  b\n",
	"empty:\n",
	"tilde: ~\n",
	"größe: übergroß # Maß\n",
	"\"quoted key\": 1.10\n",
	"yes: 1.10\n\n", // the blank line goes with the key above it
	"# after a blank line\nlast: 0.50\n# the end\n",
}

func awkwardFile(extras ...string) string {
	return "---\n# x-1\ntitle: T\nstatus: todo\n" + strings.Join(extras, "") + "---\n\nbody\n"
}

func mustParse(t *testing.T, content string) *Item {
	t.Helper()
	b, err := Parse(strings.NewReader(content))
	if err != nil {
		t.Fatalf("Parse: %v\n%s", err, content)
	}
	b.ID = "x-1"
	return b
}

func wantRender(t *testing.T, b *Item, want string) {
	t.Helper()
	got, err := b.Render()
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != want {
		t.Errorf("rendered\n%s\nwant\n%s", got, want)
	}
}

func TestRenderKeepsTheTextOfUntouchedExtraKeys(t *testing.T) {
	file := awkwardFile(awkwardExtras...)
	wantRender(t, mustParse(t, file), file)

	b := mustParse(t, file)
	b.Status = "completed"
	wantRender(t, b, strings.Replace(file, "status: todo", "status: completed", 1))

	// Each key changed on its own: the others stay, and the key its place.
	for i, source := range awkwardExtras {
		if i == len(awkwardExtras)-1 {
			continue // its text starts and ends with other lines, see below
		}
		alone, err := parseExtra([]byte("---\n" + source + "---\n"))
		if err != nil || len(alone) != 1 {
			t.Fatalf("%q reads as %v, %v", source, alone, err)
		}
		b := mustParse(t, file)
		for key := range alone {
			b.Extra[key] = "new"
			extras := append([]string(nil), awkwardExtras...)
			encoded, _ := encodeExtra(key, "new")
			comment := ""
			if strings.HasPrefix(source, "#") {
				comment = source[:strings.Index(source, "list:")]
			}
			extras[i] = comment + string(encoded)
			wantRender(t, b, awkwardFile(extras...))

			b = mustParse(t, file)
			delete(b.Extra, key)
			extras[i] = ""
			wantRender(t, b, awkwardFile(extras...))
		}
	}

	b = mustParse(t, file)
	b.Extra["last"] = "new"
	wantRender(t, b, strings.Replace(file, "last: 0.50", "last: new", 1))
}

func TestRenderPutsNewExtraKeysLast(t *testing.T) {
	b := mustParse(t, awkwardFile("z: 1.10\n", "m: 007\n"))
	b.Extra["b"], b.Extra["a"] = "x", 1
	want := awkwardFile("z: 1.10\n", "m: 007\n", "a: 1\n", "b: x\n")
	wantRender(t, b, want)

	// After the write the item stands on the new bytes, as if read from them.
	b.SetContentETag([]byte(want))
	fresh := mustParse(t, want)
	if b.ETag() != fresh.ETag() {
		t.Errorf("etag %s after the write, %s after a read", b.ETag(), fresh.ETag())
	}
	for _, it := range []*Item{b, fresh} {
		it.Extra["0"] = "new"
		wantRender(t, it, awkwardFile("z: 1.10\n", "m: 007\n", "a: 1\n", "b: x\n", "\"0\": new\n"))
	}
}

// Extra keys may stand anywhere; the managed fields go first, as ever.
func TestRenderMovesExtraKeysBehindTheManagedFields(t *testing.T) {
	b := mustParse(t, "---\n# x-1\n# why\nver: 1.10\ntitle: T\n# about num\nnum: 007 # agent\nstatus: todo\n---\n\nbody\n")
	wantRender(t, b, awkwardFile("# why\nver: 1.10\n", "# about num\nnum: 007 # agent\n"))
}

func TestRenderKeepsCRLFOfUntouchedExtraKeys(t *testing.T) {
	b := mustParse(t, strings.ReplaceAll(awkwardFile("ver: 1.10 # v\n", "list:\n  - 007\n"), "\n", "\r\n"))
	want := awkwardFile("ver: 1.10 # v\r\n", "list:\r\n  - 007\r\n")
	want = strings.TrimSuffix(want, "\n") + "\r\n"
	wantRender(t, b, want)
	wantRender(t, mustParse(t, want), want)
}

// What cannot be copied line by line is encoded, so that the file reads as
// before.
func TestRenderEncodesWhatCannotBeCopied(t *testing.T) {
	for name, extras := range map[string]string{
		"alias of another key":       "base: &b {x: 1.10}\ncopy: *b\nnum: 007\n",
		"alias of a managed field":   "copy: *t\nnum: 007\n",
		"merge of another key":       "base: &b {x: 1.10}\n<<: *b\nnum: 007\n",
		"merge of a map":             "<<: {x: 1.10, y: 2}\nnum: 007\n",
		"duplicate key":              "num: 1.10\nver: 1.10\nnum: 007\n",
		"document end":               "num: 007\n...\n",
		"explicit key":               "? num\n: 007\n",
		"key on the line of another": "num: 007\n",
	} {
		t.Run(name, func(t *testing.T) {
			file := strings.Replace(awkwardFile(extras), "title: T", "title: &t T", 1)
			if strings.HasPrefix(name, "key on") {
				file = "---\n{title: T, status: todo, num: 007, ver: 1.10}\n---\n\nbody\n"
			}
			for _, change := range []bool{false, true} {
				b := mustParse(t, file)
				if change {
					b.Extra["added"] = "x"
				}
				content, err := b.Render()
				if err != nil {
					t.Fatal(err)
				}
				got := mustParse(t, string(content))
				if !reflect.DeepEqual(got.Extra, b.Extra) || got.Title != "T" || got.Status != "todo" || got.Body != "body" {
					t.Errorf("change %v: read back %+v, want extra %v\n%s", change, got, b.Extra, content)
				}
				if name != "key on the line of another" && name != "document end" && !strings.Contains(string(content), "007") {
					t.Errorf("change %v: num lost its text\n%s", change, content)
				}
			}
		})
	}
}

// The indentation of the whole mapping, too, does not survive below the fields
// Lif writes at the first column.
func TestRenderEncodesAnIndentedFrontMatter(t *testing.T) {
	b := mustParse(t, "---\n  title: T\n  status: todo\n  num: 007\n---\n\nbody\n")
	wantRender(t, b, awkwardFile("num: 7\n"))
}

func TestBodyKeepsBlankLinesAtItsEnd(t *testing.T) {
	for _, body := range []string{"", "a", "a\n", "a\n\n", "a\n\n\n\n", "\n", "\n\n", "\n\na\n\n", "a\r\n", "a\r\n\r\n", " \n"} {
		b := &Item{ID: "x-1", Title: "T", Status: "todo", Body: body}
		written, err := b.Render()
		if err != nil {
			t.Fatal(err)
		}
		t.Run(fmt.Sprintf("%q", body), func(t *testing.T) { wantRender(t, mustParse(t, string(written)), string(written)) })
	}
}

// Values that Lif encodes one by one read as they did in one document.
func TestEncodeExtraEndsNoDocument(t *testing.T) {
	for _, v := range []string{"a\n\n", "a\n\n\n", "a\n", "...", "|", ""} {
		b := &Item{ID: "x-1", Title: "T", Status: "todo", Extra: map[string]any{"a": v, "b": v, "c": []any{v}}}
		content, err := b.Render()
		if err != nil {
			t.Fatal(err)
		}
		if got := mustParse(t, string(content)); !reflect.DeepEqual(got.Extra, b.Extra) {
			t.Errorf("%q reads back as %v\n%s", v, got.Extra, content)
		}
	}
}
