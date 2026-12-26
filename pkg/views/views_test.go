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
		{"built-in statuses", config.Default(), []string{"ready", "in-progress", "roadmap"}},
		{"to-review configured", withReview, []string{"ready", "in-progress", "to-review", "roadmap"}},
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

// The web codec test (frontend-next view-url.test.ts) reads the same strings.
func TestStarterQueriesUseTheWebCodecShape(t *testing.T) {
	cfg := config.Default()
	cfg.Statuses = []config.StatusOverride{{Name: "to-review"}}
	want := []views.View{
		{ID: "ready", Name: "Ready", Query: "ready=1"},
		{ID: "in-progress", Name: "In progress", Query: "f.status=in-progress"},
		{ID: "to-review", Name: "To review", Query: "f.status=to-review"},
		{ID: "roadmap", Name: "Roadmap", Query: "view=roadmap"},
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
		"duplicate ID":   "views:\n  - {id: a, name: A, query: ''}\n  - {id: a, name: B, query: ''}\n",
		"home not found": "home: x\nviews: []\n",
		"two documents":  "views: []\n---\nviews:\n  - {id: a, name: A, query: ''}\n",
		"too large":      "views: []\n#" + strings.Repeat("x", 1<<20) + "\n",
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

func TestReadHandWrittenEmptyFileAnswersNoViews(t *testing.T) {
	for name, content := range map[string]string{"empty file": "", "empty list": "views: []\n"} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.WriteFile(filepath.Join(dir, views.FileName), []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}
			set, err := views.Read(dir, config.Default())
			if err != nil {
				t.Fatal(err)
			}
			if set.Views == nil || len(set.Views) != 0 {
				t.Errorf("views = %#v, want an empty list, not the starter set", set.Views)
			}
		})
	}
}

// An older lif reads a newer file and ignores its new keys, but refuses to
// write over it: the write would drop them.
func TestUnknownKeysAreReadButNeverDropped(t *testing.T) {
	dir := t.TempDir()
	content := "views:\n  - {id: a, name: A, query: q=x, color: red}\nfolders: []\n"
	if err := os.WriteFile(filepath.Join(dir, views.FileName), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	set, err := views.Read(dir, config.Default())
	if err != nil {
		t.Fatal(err)
	}
	if want := []views.View{{ID: "a", Name: "A", Query: "q=x"}}; !reflect.DeepEqual(set.Views, want) {
		t.Errorf("views = %v, want %v", set.Views, want)
	}
	if _, err := views.Write(dir, nil, "", set.Version); err == nil || !strings.Contains(err.Error(), "does not know") {
		t.Errorf("Write() over unknown keys error = %v, want a refusal that names them", err)
	}
	if got := readFile(t, dir); got != content {
		t.Errorf("file changed to %q", got)
	}
}

func TestDuplicateNameErrorNamesTheOtherView(t *testing.T) {
	_, err := views.Write(t.TempDir(), []views.View{{ID: "a1", Name: "Bugs"}, {ID: "b2", Name: "bugs"}}, "", item.ETagOf(nil))
	if err == nil || !strings.Contains(err.Error(), `"Bugs"`) || strings.Contains(err.Error(), "a1") {
		t.Errorf("error = %v, want it to name the view \"Bugs\", not its ID", err)
	}
}

// Reading anything but a regular file could block (a FIFO) or never end (a
// link to /dev/zero); it is malformed and never replaced.
func TestNonRegularFileIsAnErrorAndNeverReplaced(t *testing.T) {
	cases := map[string]func(t *testing.T, path string){
		"directory": func(t *testing.T, path string) {
			if err := os.Mkdir(path, 0o755); err != nil {
				t.Fatal(err)
			}
		},
	}
	if _, err := os.Stat("/dev/zero"); err == nil {
		cases["link to /dev/zero"] = func(t *testing.T, path string) {
			if err := os.Symlink("/dev/zero", path); err != nil {
				t.Skip("no symlinks:", err)
			}
		}
	}
	for name, setup := range cases {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, views.FileName)
			setup(t, path)
			before, _ := os.Lstat(path)
			if _, err := views.Read(dir, config.Default()); err == nil {
				t.Error("Read() succeeded")
			}
			if _, err := views.Write(dir, nil, "", item.ETagOf(nil)); err == nil {
				t.Error("Write() succeeded")
			}
			if after, err := os.Lstat(path); err != nil || after.Mode() != before.Mode() {
				t.Errorf("%s was replaced", views.FileName)
			}
		})
	}
}

func TestNamesRefuseFormatCharacters(t *testing.T) {
	// U+202E RIGHT-TO-LEFT OVERRIDE (Cf) makes "Bugs" render as another name.
	_, err := views.Write(t.TempDir(), []views.View{{ID: "a", Name: "\u202eBugs"}}, "", item.ETagOf(nil))
	var invalid *itemcore.ValidationError
	if !errors.As(err, &invalid) {
		t.Errorf("Write() error = %v, want a ValidationError", err)
	}
}

func TestWriteKeepsTheFileMode(t *testing.T) {
	dir := t.TempDir()
	set, err := views.Write(dir, nil, "", item.ETagOf(nil))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, views.FileName)
	if info, _ := os.Stat(path); info.Mode().Perm() != 0o644 {
		t.Errorf("new file mode = %v, want 0644", info.Mode().Perm())
	}
	if err := os.Chmod(path, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := views.Write(dir, []views.View{{ID: "a", Name: "A"}}, "", set.Version); err != nil {
		t.Fatal(err)
	}
	if info, _ := os.Stat(path); info.Mode().Perm() != 0o600 {
		t.Errorf("mode after rewrite = %v, want 0600", info.Mode().Perm())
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

// The message of a failed write reaches the clients of the server.
func TestWriteErrorNamesNoServerPath(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "gone")
	_, err := views.Write(dir, nil, "", item.ETagOf(nil))
	if err == nil || !strings.Contains(err.Error(), views.FileName) || strings.Contains(err.Error(), filepath.Dir(dir)) {
		t.Errorf("Write() = %v, want an error that names only %s", err, views.FileName)
	}
}
