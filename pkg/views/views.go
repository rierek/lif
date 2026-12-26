// Package views keeps the saved views of the web UI in one file, views.yml in
// the store directory. A view is a name and the view part of the items URL,
// stored verbatim as the web codec writes it. The file belongs to the project
// and travels with git; the item loader reads only *.md and never sees it.
//
// Format:
//
//	home: wip           # optional: the ID of the view `/` opens
//	views:
//	    - id: wip       # [A-Za-z0-9_-], at most 64; the URL names a view by it
//	      name: WIP     # shown in the sidebar; unique, case-insensitive
//	      query: f.status=in-progress&sort=-updated
//
// Without the file the project has the starter views (Starter). The first
// write creates the file; an empty list stays empty.
package views

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"gopkg.in/yaml.v3"

	"github.com/rierek/lif/internal/fserr"
	"github.com/rierek/lif/internal/fsretry"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// FileName is the name of the views file in the store directory.
const FileName = "views.yml"

const (
	// MaxViews is the most views the file holds.
	MaxViews = 200
	// MaxNameLength is the longest name, in characters.
	MaxNameLength = 100
	// MaxQueryBytes is the longest query.
	MaxQueryBytes = 4096
	// maxFileBytes is the largest views file read; MaxViews full views fit.
	maxFileBytes = 1 << 20
)

// header opens every written file, so a reader of the repository knows what
// the file is and who writes it.
const header = "# Saved views of the lif web UI. query is the view part of the items URL.\n"

var idPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// View is one saved view.
type View struct {
	ID    string `yaml:"id"`
	Name  string `yaml:"name"`
	Query string `yaml:"query"`
}

// Set is the views of a project as one versioned whole.
type Set struct {
	Views []View
	// Home is the ID of the view `/` opens; empty for none.
	Home string
	// Version is the hash of the file bytes (item.ETagOf); without a file,
	// the hash of no bytes. A write names the version it was made against.
	Version string
}

type file struct {
	Home  string `yaml:"home,omitempty"`
	Views []View `yaml:"views"`
}

// Starter is the views a project without a views file has: Ready (the quick
// filter), In progress and To review, each when that status is configured, and
// Roadmap. Their IDs are stable, so a link to a starter view keeps working
// after the first write.
func Starter(cfg *config.Config) []View {
	out := []View{{ID: "ready", Name: "Ready", Query: "ready=1"}}
	for _, v := range []View{
		{ID: "in-progress", Name: "In progress", Query: "f.status=in-progress"},
		{ID: "to-review", Name: "To review", Query: "f.status=to-review"},
	} {
		if cfg.IsValidStatus(v.ID) {
			out = append(out, v)
		}
	}
	return append(out, View{ID: "roadmap", Name: "Roadmap", Query: "view=roadmap"})
}

// Read returns the views of the store directory dir: the file's, or the
// starter views of cfg when there is no file. A file that does not parse or
// breaks a rule of Validate is an error.
func Read(dir string, cfg *config.Config) (Set, error) {
	content, err := readFile(dir)
	if err != nil {
		return Set{}, err
	}
	if content == nil {
		return Set{Views: Starter(cfg), Version: item.ETagOf(nil)}, nil
	}
	f, err := parse(content, false)
	if err != nil {
		return Set{}, err
	}
	return Set{Views: f.Views, Home: f.Home, Version: item.ETagOf(content)}, nil
}

// writeMu serialises the compare and the write of Write.
// ponytail: one lock per process; two servers on one store can still race
// between compare and rename. Add a file lock if that setup becomes real.
var writeMu sync.Mutex

// Write replaces the views of dir with list and home, if the file still has
// version ifMatch; otherwise it fails with an itemcore.ETagMismatchError and
// changes nothing. A home that names a view this write deletes is cleared.
// A file that does not parse is never overwritten.
func Write(dir string, list []View, home, ifMatch string) (Set, error) {
	writeMu.Lock()
	defer writeMu.Unlock()

	content, err := readFile(dir)
	if err != nil {
		return Set{}, err
	}
	var current file
	if content != nil {
		if current, err = parse(content, true); err != nil {
			return Set{}, err
		}
	}
	if version := item.ETagOf(content); version != ifMatch {
		return Set{}, &itemcore.ETagMismatchError{Provided: ifMatch, Current: version}
	}
	if home != "" && !hasID(list, home) && hasID(current.Views, home) {
		home = ""
	}
	if list == nil {
		list = []View{}
	}
	next := file{Home: home, Views: list}
	if err := next.validate(); err != nil {
		return Set{}, err
	}

	var buf bytes.Buffer
	buf.WriteString(header)
	if err := yaml.NewEncoder(&buf).Encode(next); err != nil {
		return Set{}, fmt.Errorf("encoding %s: %w", FileName, err)
	}
	if err := writeAtomic(filepath.Join(dir, FileName), buf.Bytes()); err != nil {
		return Set{}, err
	}
	return Set{Views: list, Home: home, Version: item.ETagOf(buf.Bytes())}, nil
}

// readFile returns the bytes of the views file, nil when there is none.
// Anything but a regular file (a directory, a FIFO, a link to a device) and a
// file over maxFileBytes is malformed: reading it could block or never end.
func readFile(dir string) ([]byte, error) {
	path := filepath.Join(dir, FileName)
	// Stat before Open: opening a FIFO blocks until a writer comes.
	info, err := os.Stat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("reading %s: %w", FileName, fserr.Pathless(err))
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%s is malformed: not a regular file", FileName)
	}
	var f *os.File
	err = fsretry.Do(func() (err error) {
		f, err = os.Open(path)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("reading %s: %w", FileName, fserr.Pathless(err))
	}
	defer f.Close()
	// Check the opened file again: the path may have been replaced meanwhile.
	if info, err = f.Stat(); err != nil || !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%s is malformed: not a regular file", FileName)
	}
	content, err := io.ReadAll(io.LimitReader(f, maxFileBytes+1))
	if err != nil {
		return nil, fmt.Errorf("reading %s: %w", FileName, fserr.Pathless(err))
	}
	if len(content) > maxFileBytes {
		return nil, fmt.Errorf("%s is malformed: larger than %d bytes", FileName, maxFileBytes)
	}
	return content, nil // ReadAll gives an empty file as []byte{}: no views, not the starter set
}

// isControl matches control (Cc) and format (Cf) characters: a format
// character such as a right-to-left override makes a name read as another.
func isControl(r rune) bool { return unicode.In(r, unicode.Cc, unicode.Cf) }

// parse decodes and checks file content. A read ignores keys it does not know,
// so an older lif keeps showing a newer file; a write (strict) refuses them
// instead of dropping them.
func parse(content []byte, strict bool) (file, error) {
	var f file
	dec := yaml.NewDecoder(bytes.NewReader(content))
	if err := dec.Decode(&f); err != nil && !errors.Is(err, io.EOF) {
		return file{}, fmt.Errorf("%s is malformed: %w", FileName, err)
	}
	// A second document would be dropped by the next write.
	if err := dec.Decode(new(yaml.Node)); !errors.Is(err, io.EOF) {
		return file{}, fmt.Errorf("%s is malformed: more than one YAML document", FileName)
	}
	if f.Views == nil {
		f.Views = []View{}
	}
	if err := f.validate(); err != nil {
		// %v: a broken file is no ValidationError of the caller's request.
		return file{}, fmt.Errorf("%s is malformed: %v", FileName, err)
	}
	if strict {
		// The file decoded above, so a failure here is a key it does not know.
		known := yaml.NewDecoder(bytes.NewReader(content))
		known.KnownFields(true)
		if err := known.Decode(new(file)); err != nil && !errors.Is(err, io.EOF) {
			return file{}, fmt.Errorf("%s holds keys this lif does not know, and a write would drop them; update lif: %w", FileName, err)
		}
	}
	return f, nil
}

// validate checks the rules every stored list keeps: at most MaxViews views,
// each with a valid unique ID, a unique non-empty name and a query within the
// limits, and a home that names one of them.
func (f file) validate() error {
	if len(f.Views) > MaxViews {
		return itemcore.Invalid("invalid views: %d views exceed the limit of %d", len(f.Views), MaxViews)
	}
	ids := make(map[string]bool, len(f.Views))
	names := make(map[string]string, len(f.Views))
	for _, v := range f.Views {
		if !idPattern.MatchString(v.ID) {
			return itemcore.Invalid("invalid view ID %q: use 1 to 64 letters, digits, '-' or '_'", v.ID)
		}
		if ids[v.ID] {
			return itemcore.Invalid("invalid views: ID %q is used twice", v.ID)
		}
		ids[v.ID] = true
		if strings.TrimSpace(v.Name) == "" {
			return itemcore.Invalid("invalid view name: must not be empty")
		}
		if n := utf8.RuneCountInString(v.Name); n > MaxNameLength {
			return itemcore.Invalid("invalid view name: %d characters exceed the limit of %d", n, MaxNameLength)
		}
		if strings.ContainsFunc(v.Name, isControl) {
			return itemcore.Invalid("invalid view name: must not contain control or format characters")
		}
		key := strings.ToLower(strings.TrimSpace(v.Name))
		if other, dup := names[key]; dup {
			return itemcore.Invalid("invalid view name %q: the view %q has this name", v.Name, other)
		}
		names[key] = v.Name
		if len(v.Query) > MaxQueryBytes {
			return itemcore.Invalid("invalid view query: %d bytes exceed the limit of %d", len(v.Query), MaxQueryBytes)
		}
		if strings.ContainsFunc(v.Query, isControl) {
			return itemcore.Invalid("invalid view query: must not contain control or format characters")
		}
	}
	if f.Home != "" && !ids[f.Home] {
		return itemcore.Invalid("invalid home view %q: no view has this ID", f.Home)
	}
	return nil
}

func hasID(list []View, id string) bool {
	for _, v := range list {
		if v.ID == id {
			return true
		}
	}
	return false
}

// writeAtomic replaces path with content through a synced temp file in the
// same directory and a rename, so a reader sees the old file or the new one.
func writeAtomic(path string, content []byte) error {
	mode := fs.FileMode(0o644) // a new file; an existing one keeps its mode
	if info, err := os.Stat(path); err == nil {
		mode = info.Mode().Perm()
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".tmp.*")
	if err != nil {
		return fmt.Errorf("writing %s: %w", FileName, fserr.Pathless(err))
	}
	defer os.Remove(tmp.Name()) // a no-op after the rename
	if _, err := tmp.Write(content); err != nil {
		tmp.Close()
		return fmt.Errorf("writing %s: %w", FileName, fserr.Pathless(err))
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return fmt.Errorf("writing %s: %w", FileName, fserr.Pathless(err))
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("writing %s: %w", FileName, fserr.Pathless(err))
	}
	if err := os.Chmod(tmp.Name(), mode); err != nil {
		return fmt.Errorf("writing %s: %w", FileName, fserr.Pathless(err))
	}
	if err := fsretry.Do(func() error { return os.Rename(tmp.Name(), path) }); err != nil {
		return fmt.Errorf("writing %s: %w", FileName, fserr.Pathless(err))
	}
	return nil
}
