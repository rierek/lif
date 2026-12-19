package views_test

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/views"
)

func ids(list []views.View) []string {
	out := make([]string, len(list))
	for i, v := range list {
		out[i] = v.ID
	}
	return out
}

func readFile(t *testing.T, dir string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, views.FileName))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestReadWithoutFileAnswersStarterViews(t *testing.T) {
	withReview := config.Default()
	withReview.Statuses = []config.StatusOverride{{Name: "to-review"}}

	for _, tc := range []struct {
		name string
		cfg  *config.Config
		want []string
	}{
		{"built-in statuses", config.Default(), []string{"in-progress", "blocked"}},
		{"to-review configured", withReview, []string{"in-progress", "to-review", "blocked"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			set, err := views.Read(t.TempDir(), tc.cfg)
			if err != nil {
				t.Fatal(err)
			}
			if got := ids(set.Views); !reflect.DeepEqual(got, tc.want) {
				t.Errorf("starter IDs = %v, want %v", got, tc.want)
			}
			if set.Home != "" || set.Version != item.ETagOf(nil) {
				t.Errorf("home %q, version %q; want none and the version of no file", set.Home, set.Version)
			}
		})
	}
}

func TestStarterQueriesUseTheWebCodecShape(t *testing.T) {
	cfg := config.Default()
	cfg.Statuses = []config.StatusOverride{{Name: "to-review"}}
	want := []views.View{
		{ID: "in-progress", Name: "In progress", Query: "f.status=in-progress"},
		{ID: "to-review", Name: "To review", Query: "f.status=to-review"},
		{ID: "blocked", Name: "Blocked", Query: "blocked=1"},
	}
	if got := views.Starter(cfg); !reflect.DeepEqual(got, want) {
		t.Errorf("Starter() = %v, want %v", got, want)
	}
}

func TestWriteEmptyListCreatesFileThatStaysEmpty(t *testing.T) {
	dir := t.TempDir()
	if _, err := views.Write(dir, nil, "", item.ETagOf(nil)); err != nil {
		t.Fatal(err)
	}
	set, err := views.Read(dir, config.Default())
	if err != nil {
		t.Fatal(err)
	}
	if len(set.Views) != 0 || set.Views == nil {
		t.Errorf("views after writing none = %#v, want an empty list, not the starter set", set.Views)
	}
}

func TestWriteReadRoundTrip(t *testing.T) {
	dir := t.TempDir()
	list := []views.View{
		{ID: "wip", Name: "WIP: mine", Query: "f.status=in-progress&q=login%20form&sort=-updated"},
		{ID: "bugs", Name: "Bugs # open", Query: "f.type=bug&x.status=completed"},
	}
	written, err := views.Write(dir, list, "bugs", item.ETagOf(nil))
	if err != nil {
		t.Fatal(err)
	}
	got, err := views.Read(dir, config.Default())
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, written) || !reflect.DeepEqual(got.Views, list) || got.Home != "bugs" {
		t.Errorf("read %+v, wrote %+v", got, written)
	}
	if got.Version != item.ETagOf([]byte(readFile(t, dir))) {
		t.Errorf("version %q is not the hash of the file", got.Version)
	}
}

// The file format is a one-way door: it lands in people's stores.
func TestWriteFormat(t *testing.T) {
	dir := t.TempDir()
	list := []views.View{{ID: "wip", Name: "WIP", Query: "f.status=in-progress&sort=-updated"}}
	if _, err := views.Write(dir, list, "wip", item.ETagOf(nil)); err != nil {
		t.Fatal(err)
	}
	want := `# Saved views of the lif web UI. query is the view part of the items URL.
home: wip
views:
    - id: wip
      name: WIP
      query: f.status=in-progress&sort=-updated
`
	if got := readFile(t, dir); got != want {
		t.Errorf("file =\n%s\nwant\n%s", got, want)
	}
}

func TestMalformedFileIsAnErrorAndNeverOverwritten(t *testing.T) {
	for name, content := range map[string]string{
		"not yaml":       "views: [\n",
		"unknown key":    "views: []\nfilters: []\n",
		"duplicate ID":   "views:\n  - {id: a, name: A, query: ''}\n  - {id: a, name: B, query: ''}\n",
		"home not found": "home: x\nviews: []\n",
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, views.FileName)
			if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}
			if _, err := views.Read(dir, config.Default()); err == nil {
				t.Error("Read() of a malformed file succeeded")
			}
			_, err := views.Write(dir, nil, "", item.ETagOf([]byte(content)))
			if err == nil {
				t.Error("Write() over a malformed file succeeded")
			}
			var invalid *itemcore.ValidationError
			if errors.As(err, &invalid) {
				t.Errorf("a broken file reads as a refused request: %v", err)
			}
			if got := readFile(t, dir); got != content {
				t.Errorf("file changed to %q", got)
			}
		})
	}
}

func TestWriteWithStaleVersionChangesNothing(t *testing.T) {
	dir := t.TempDir()
	first, err := views.Write(dir, []views.View{{ID: "a", Name: "A"}}, "", item.ETagOf(nil))
	if err != nil {
		t.Fatal(err)
	}
	before := readFile(t, dir)

	_, err = views.Write(dir, nil, "", item.ETagOf(nil))
	var mismatch *itemcore.ETagMismatchError
	if !errors.As(err, &mismatch) || mismatch.Current != first.Version {
		t.Fatalf("stale write error = %v, want an ETagMismatchError naming %s", err, first.Version)
	}
	if got := readFile(t, dir); got != before {
		t.Errorf("file changed to %q", got)
	}
}

func TestWriteClearsHomeOfDeletedView(t *testing.T) {
	dir := t.TempDir()
	list := []views.View{{ID: "a", Name: "A"}, {ID: "b", Name: "B"}}
	set, err := views.Write(dir, list, "a", item.ETagOf(nil))
	if err != nil {
		t.Fatal(err)
	}
	set, err = views.Write(dir, list[1:], "a", set.Version)
	if err != nil {
		t.Fatal(err)
	}
	if set.Home != "" {
		t.Errorf("home = %q after deleting its view, want none", set.Home)
	}
	if got, _ := views.Read(dir, config.Default()); got.Home != "" {
		t.Errorf("stored home = %q, want none", got.Home)
	}
}

func TestWriteRefusesInvalidInput(t *testing.T) {
	ok := views.View{ID: "a", Name: "A", Query: "q=x"}
	for name, tc := range map[string]struct {
		list []views.View
		home string
	}{
		"empty name":           {[]views.View{{ID: "a", Name: "  "}}, ""},
		"duplicate name":       {[]views.View{ok, {ID: "b", Name: " a "}}, ""},
		"duplicate ID":         {[]views.View{ok, {ID: "a", Name: "B"}}, ""},
		"empty ID":             {[]views.View{{Name: "A"}}, ""},
		"ID outside URL chars": {[]views.View{{ID: "a/b", Name: "A"}}, ""},
		"name too long":        {[]views.View{{ID: "a", Name: strings.Repeat("n", views.MaxNameLength+1)}}, ""},
		"name with newline":    {[]views.View{{ID: "a", Name: "A\nB"}}, ""},
		"query too long":       {[]views.View{{ID: "a", Name: "A", Query: strings.Repeat("q", views.MaxQueryBytes+1)}}, ""},
		"home never existed":   {[]views.View{ok}, "zz"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			_, err := views.Write(dir, tc.list, tc.home, item.ETagOf(nil))
			var invalid *itemcore.ValidationError
			if !errors.As(err, &invalid) {
				t.Errorf("Write() error = %v, want a ValidationError", err)
			}
			if _, statErr := os.Stat(filepath.Join(dir, views.FileName)); !os.IsNotExist(statErr) {
				t.Error("a refused write created the file")
			}
		})
	}
}

// A write goes through a temp file and a rename: when the temp file cannot be
// made, the old file stays whole and no stray file is left behind.
func TestWriteIsAtomic(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root ignores directory permissions")
	}
	dir := t.TempDir()
	set, err := views.Write(dir, []views.View{{ID: "a", Name: "A"}}, "", item.ETagOf(nil))
	if err != nil {
		t.Fatal(err)
	}
	before := readFile(t, dir)
	if entries, _ := os.ReadDir(dir); len(entries) != 1 {
		t.Errorf("after a write the directory holds %d entries, want only %s", len(entries), views.FileName)
	}
	if err := os.Chmod(dir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0o700) })

	if _, err := views.Write(dir, nil, "", set.Version); err == nil {
		t.Fatal("Write() into a read-only directory succeeded")
	}
	if got := readFile(t, dir); got != before {
		t.Errorf("file changed to %q", got)
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 1 {
		t.Errorf("directory holds %d entries, want only %s", len(entries), views.FileName)
	}
}
