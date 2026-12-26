package itemcore

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/fsnotify/fsnotify"
	"golang.org/x/sys/unix"
)

// movedWatcher is a watcher whose watched folder was moved, and that has so many
// events to go through before it learns of the move that it is still busy when
// it is closed. fd is its descriptor.
func movedWatcher(t *testing.T) (w *fsnotify.Watcher, fd int) {
	t.Helper()
	free, err := unix.Open("/", unix.O_RDONLY, 0) // the number the next one gets
	if err != nil {
		t.Fatal(err)
	}
	_ = unix.Close(free)
	w, err = fsnotify.NewWatcher()
	if err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	dir, other := filepath.Join(root, "dir"), filepath.Join(root, "other")
	for _, d := range []string{dir, other} {
		if err := os.Mkdir(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Add(dir); err != nil {
		t.Fatal(err)
	}
	// Nobody reads this event yet: the watcher waits, and what follows piles up.
	if err := os.Mkdir(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	for range 3000 { // each leaves an event that needs no reader; one read of fsnotify takes 4096
		if err := w.Add(other); err != nil {
			t.Fatal(err)
		}
		if err := w.Remove(other); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Rename(dir, dir+"-moved"); err != nil {
		t.Fatal(err)
	}
	<-w.Events
	return w, free
}

func isOpen(fd int) bool {
	_, err := unix.FcntlInt(uintptr(fd), unix.F_GETFD, 0)
	return err == nil
}

// A watcher opened while another one closes gets its descriptor number. What the
// closing one still does must not take a watch away from the new one.
func TestCloseWatcherLeavesANewWatcherAlone(t *testing.T) {
	for round := range 100 {
		dir := t.TempDir()
		old, fd := movedWatcher(t)
		// Close at another moment of its work in each round.
		time.Sleep(time.Duration(round%20) * 2 * time.Microsecond)
		closed := make(chan struct{})
		go func() { closeWatcher(old); close(closed) }()
		for isOpen(fd) { // the new watcher is to get this number
			runtime.Gosched()
		}

		w, err := fsnotify.NewWatcher()
		if err != nil {
			t.Fatal(err)
		}
		if err := w.Add(dir); err != nil {
			t.Fatal(err)
		}
		<-closed
		if err := os.WriteFile(filepath.Join(dir, "new"), nil, 0o644); err != nil {
			t.Fatal(err)
		}
		select {
		case <-w.Events:
		case <-time.After(2 * time.Second):
			t.Fatalf("round %d: the new watcher reports nothing", round)
		}
		closeWatcher(w)
	}
}

// A folder that is moved and then deleted ends in an error inside fsnotify,
// which nobody reads once the watcher closes.
func TestCloseWatcherAfterAMoveAndDelete(t *testing.T) {
	w, err := fsnotify.NewWatcher()
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(t.TempDir(), "dir")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := w.Add(dir); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"a", "b"} {
		if err := os.Mkdir(filepath.Join(dir, name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Rename(dir, dir+"-moved"); err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(dir + "-moved"); err != nil {
		t.Fatal(err)
	}
	for range 2 { // up to the event of the move
		<-w.Events
	}

	closed := make(chan struct{})
	go func() { closeWatcher(w); close(closed) }()
	select {
	case <-closed:
	case <-time.After(5 * time.Second):
		t.Fatal("closing the watcher hangs")
	}
}
