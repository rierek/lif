package devices

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"
)

const testToken = "an-invented-token-of-32-characters"

// clock is a time the test moves.
type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *clock) add(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.t = c.t.Add(d)
}

func open(t *testing.T, path, token string, c *clock) *Store {
	t.Helper()
	s, err := Open(path, filepath.Dir(path), token)
	if err != nil {
		t.Fatal(err)
	}
	if c != nil {
		s.now = c.now
	}
	return s
}

func signIn(t *testing.T, s *Store, name string) (cookie string, d Device) {
	t.Helper()
	cookie, d, err := s.SignIn(name, false)
	if err != nil {
		t.Fatal(err)
	}
	return cookie, d
}

func signedIn(s *Store, cookie string) bool {
	_, ok := s.Check(cookie)
	return ok
}

func tempFile(t *testing.T) string { return filepath.Join(t.TempDir(), "devices", "list.json") }

func newClock() *clock { return &clock{t: time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)} }

// A device stays signed in while it is used at least every 30 days, in the
// process and after a restart, and not a moment longer.
func TestSignInLastsThirtyDaysAfterTheLastUse(t *testing.T) {
	for _, path := range []string{"", tempFile(t)} {
		c := newClock()
		s := open(t, path, testToken, c)
		cookie, _ := signIn(t, s, "Phone")

		for range 3 {
			c.add(Lifetime - time.Minute)
			if !signedIn(s, cookie) {
				t.Fatalf("path %q: signed out within 30 days of the last use", path)
			}
		}
		if path != "" {
			s = open(t, path, testToken, c) // the restart
			c.add(Lifetime - time.Minute)
			if !signedIn(s, cookie) {
				t.Errorf("signed out by a restart")
			}
		}
		c.add(Lifetime)
		if signedIn(s, cookie) || len(s.List()) != 0 {
			t.Errorf("path %q: still signed in after 30 days without use", path)
		}
	}
}

// Two uses within an hour write once; memory holds the exact time.
func TestLastUseIsWrittenOncePerHour(t *testing.T) {
	path, c := tempFile(t), newClock()
	s := open(t, path, testToken, c)
	cookie, _ := signIn(t, s, "Phone")
	before, _ := os.ReadFile(path)

	c.add(59 * time.Minute)
	signedIn(s, cookie)
	if after, _ := os.ReadFile(path); string(after) != string(before) {
		t.Error("a use within the hour was written")
	}
	if got := s.List()[0].LastUsed; !got.Equal(c.now()) {
		t.Errorf("last use = %v, want %v", got, c.now())
	}
	c.add(time.Minute)
	signedIn(s, cookie)
	if after, _ := os.ReadFile(path); string(after) == string(before) {
		t.Error("a use after an hour was not written")
	}
}

func TestCheckRefusesEveryOtherCookie(t *testing.T) {
	s := open(t, tempFile(t), testToken, nil)
	cookie, d := signIn(t, s, "Phone")
	other, _ := signIn(t, s, "Tablet")
	if got, ok := s.Check(cookie); !ok || got.ID != d.ID || got.Name != "Phone" {
		t.Fatalf("Check = %+v, %v", got, ok)
	}
	_, secret, _ := strings.Cut(cookie, ".")
	_, otherSecret, _ := strings.Cut(other, ".")
	for _, bad := range []string{"", ".", d.ID, d.ID + ".", d.ID + "." + otherSecret, "." + secret, cookie + "x", d.ID + "." + hashSecret(secret), testToken} {
		if signedIn(s, bad) {
			t.Errorf("the cookie %q signs in", bad)
		}
	}
}

// Another access token, which is also what a new remote flag gives, signs
// every device out, and leaves the records of the first one alone.
func TestAnotherTokenSignsEveryDeviceOut(t *testing.T) {
	path := tempFile(t)
	first := open(t, path, testToken, nil)
	cookie, d := signIn(t, first, "Phone")
	second := open(t, path, testToken+"x", nil)
	if signedIn(second, cookie) || len(second.List()) != 0 {
		t.Error("a device of the old token is signed in under the new one")
	}
	if err := second.Remove(d.ID); !errors.Is(err, ErrUnknown) {
		t.Errorf("Remove of a device of the other token = %v, want ErrUnknown", err)
	}
	signIn(t, second, "Tablet")
	if !signedIn(first, cookie) {
		t.Error("a sign-in under the other token removed the device")
	}
}

func TestFileIsPrivateAndHoldsNoSecret(t *testing.T) {
	path := tempFile(t)
	s := open(t, path, testToken, nil)
	cookie, _ := signIn(t, s, "Phone")
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	_, secret, _ := strings.Cut(cookie, ".")
	if strings.Contains(string(data), secret) || strings.Contains(string(data), testToken) {
		t.Errorf("the file holds a secret:\n%s", data)
	}
	var file struct {
		Store   string
		Devices []map[string]any
	}
	if err := json.Unmarshal(data, &file); err != nil || file.Store == "" || len(file.Devices) != 1 {
		t.Fatalf("file %s (%v)", data, err)
	}
	for _, key := range []string{"id", "name", "manager", "secret", "key", "created", "lastUsed"} {
		if _, ok := file.Devices[0][key]; !ok {
			t.Errorf("a record lacks %q: %s", key, data)
		}
	}
	if runtime.GOOS == "windows" {
		return
	}
	if info, _ := os.Stat(path); info.Mode().Perm() != 0o600 {
		t.Errorf("file mode %04o, want 0600", info.Mode().Perm())
	}
	if info, _ := os.Stat(filepath.Dir(path)); info.Mode().Perm() != 0o700 {
		t.Errorf("folder mode %04o, want 0700", info.Mode().Perm())
	}
	if err := os.Chmod(path, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(path, "", testToken); err == nil || !strings.Contains(err.Error(), "chmod 600") {
		t.Errorf("Open of a file others can read = %v, want an error that names the fix", err)
	}
}

func TestDamagedFileIsNotReplaced(t *testing.T) {
	path := tempFile(t)
	s := open(t, path, testToken, nil)
	cookie, _ := signIn(t, s, "Phone")
	if err := os.WriteFile(path, []byte("{half"), 0o600); err != nil {
		t.Fatal(err)
	}
	if signedIn(s, cookie) {
		t.Error("signed in by a file that does not parse")
	}
	if _, _, err := s.SignIn("Tablet", false); err == nil {
		t.Error("a sign-in replaced a file that does not parse")
	}
	if _, err := Open(path, "", testToken); err == nil {
		t.Error("Open accepts a file that does not parse")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.SignIn("Tablet", false); err != nil || len(s.List()) != 1 {
		t.Errorf("after deleting the file: %v, %d devices; want the new one only", err, len(s.List()))
	}
}

// Many changes through two lists on one file, as two servers make them, all
// arrive.
func TestTwoServersKeepEachOthersChanges(t *testing.T) {
	path := tempFile(t)
	a, b := open(t, path, testToken, nil), open(t, path, testToken, nil)
	const each = 15
	var wg sync.WaitGroup
	for _, s := range []*Store{a, b} {
		for range each {
			wg.Go(func() {
				if _, d, err := s.SignIn("Stays", false); err != nil || d.ID == "" {
					t.Errorf("SignIn: %v", err)
				}
				_, d, err := s.SignIn("Goes", false)
				if err != nil {
					t.Errorf("SignIn: %v", err)
				}
				if err := s.Remove(d.ID); err != nil {
					t.Errorf("Remove: %v", err)
				}
			})
		}
	}
	wg.Wait()
	for name, s := range map[string]*Store{"a": a, "b": b, "a new one": open(t, path, testToken, nil)} {
		if got := len(s.List()); got != 2*each {
			t.Errorf("list %s has %d devices, want %d", name, got, 2*each)
		}
	}
}

// The write that notes a use does not bring back a device that another server
// removed at the same moment: after the reader has seen the old file.
func TestAUseDoesNotBringARemovedDeviceBack(t *testing.T) {
	path, c := tempFile(t), newClock()
	a, b := open(t, path, testToken, c), open(t, path, testToken, c)
	cookie, d := signIn(t, a, "Phone")
	if !signedIn(b, cookie) {
		t.Fatal("the other server does not know the device")
	}
	c.add(2 * time.Hour)

	b.mu.Lock() // b has passed its look at the file, and a removes the device now
	if err := a.Remove(d.ID); err != nil {
		t.Fatal(err)
	}
	alive := b.use(d.ID)
	b.mu.Unlock()
	if alive || signedIn(b, cookie) || signedIn(a, cookie) || len(open(t, path, testToken, c).List()) != 0 {
		t.Errorf("the removed device is back (use reported %v)", alive)
	}
}

// failWrites makes every write to the folder of path fail, and undoes it.
func failWrites(t *testing.T, path string) (undo func()) {
	t.Helper()
	if runtime.GOOS == "windows" || os.Getuid() == 0 {
		t.Skip("needs a folder this user cannot write to")
	}
	dir := filepath.Dir(path)
	if err := os.Chmod(dir, 0o500); err != nil {
		t.Fatal(err)
	}
	undo = func() { _ = os.Chmod(dir, 0o700) }
	t.Cleanup(undo)
	return undo
}

// A write that fails signs nobody in, removes nobody, and lets a use count
// only as long as the process lives.
func TestFailedWrites(t *testing.T) {
	path, c := tempFile(t), newClock()
	s := open(t, path, testToken, c)
	cookie, d := signIn(t, s, "Phone")
	ended := make(chan struct{}, 1)
	defer s.Track(d.ID, func() { ended <- struct{}{} })()
	undo := failWrites(t, path)

	if _, _, err := s.SignIn("Tablet", false); err == nil || len(s.List()) != 1 {
		t.Errorf("SignIn = %v with %d devices, want an error and the old list", err, len(s.List()))
	}
	if err := s.Remove(d.ID); err == nil || !signedIn(s, cookie) {
		t.Errorf("Remove = %v, want an error and the device still signed in", err)
	}
	select {
	case <-ended:
		t.Error("a removal that was not saved ended the socket")
	case <-time.After(50 * time.Millisecond):
	}

	c.add(20 * 24 * time.Hour)
	if !signedIn(s, cookie) {
		t.Fatal("signed out by a use that was not saved")
	}
	c.add(20 * 24 * time.Hour)
	undo()
	if signedIn(open(t, path, testToken, c), cookie) {
		t.Error("a use that was not saved counts after a restart")
	}
}

func TestRemoveEndsTheSocketsOfThatDeviceOnly(t *testing.T) {
	path := tempFile(t)
	s := open(t, path, testToken, nil)
	cookie, phone := signIn(t, s, "Phone")
	_, tablet := signIn(t, s, "Tablet")
	ended := make(chan string, 4)
	stopOne := s.Track(phone.ID, func() { ended <- "phone 1" })
	defer s.Track(phone.ID, func() {
		// The file is written first: whoever sees the end finds the device gone.
		if signedIn(open(t, path, testToken, nil), cookie) {
			t.Error("the socket ended before the removal was written")
		}
		ended <- "phone 2"
	})()
	defer s.Track(tablet.ID, func() { ended <- "tablet" })()
	stopOne()

	if list := s.List(); !list[0].Connected || !list[1].Connected {
		t.Errorf("list %+v, want both connected", list)
	}
	if err := s.Remove(phone.ID); err != nil {
		t.Fatal(err)
	}
	if got := <-ended; got != "phone 2" || len(ended) != 0 {
		t.Errorf("ended %q and %d more, want the open socket of the phone alone", got, len(ended))
	}
	gone := make(chan struct{})
	s.Track(phone.ID, func() { close(gone) })
	select {
	case <-gone:
	case <-time.After(time.Second):
		t.Error("a socket that starts after the removal stays open")
	}
}

// An open socket keeps its device signed in, and ends when another server
// removes it.
func TestOpenSocketIsAUseAndIsChecked(t *testing.T) {
	path, c := tempFile(t), newClock()
	s := open(t, path, testToken, c)
	s.check = 5 * time.Millisecond
	cookie, d := signIn(t, s, "Phone")
	ended := make(chan struct{})
	defer s.Track(d.ID, func() { close(ended) })()

	c.add(Lifetime - time.Minute)
	deadline := time.Now().Add(5 * time.Second)
	for !s.List()[0].LastUsed.Equal(c.now()) {
		if time.Now().After(deadline) {
			t.Fatal("the open socket does not count as a use")
		}
		time.Sleep(time.Millisecond)
	}
	c.add(Lifetime - time.Minute)
	if !signedIn(s, cookie) {
		t.Error("signed out with an open socket")
	}

	if err := open(t, path, testToken, c).Remove(d.ID); err != nil {
		t.Fatal(err)
	}
	select {
	case <-ended:
	case <-time.After(5 * time.Second):
		t.Error("the socket outlives a removal by another server")
	}
}

func TestLongestUnusedDeviceGivesWay(t *testing.T) {
	c := newClock()
	s := open(t, "", testToken, c)
	first, _ := signIn(t, s, "First")
	second, _ := signIn(t, s, "Second")
	for range maxDevices - 2 {
		c.add(time.Second)
		signIn(t, s, "More")
	}
	signedIn(s, first)
	c.add(time.Second)
	last, _ := signIn(t, s, "Last")
	if len(s.List()) != maxDevices || signedIn(s, second) || !signedIn(s, first) || !signedIn(s, last) {
		t.Errorf("%d devices; second %v, first %v, last %v; want 100 without the second", len(s.List()), signedIn(s, second), signedIn(s, first), signedIn(s, last))
	}
}

func TestStoreHashFollowsSymlinks(t *testing.T) {
	dir := t.TempDir()
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(dir, link); err != nil {
		t.Skip(err)
	}
	if StoreHash(link) != StoreHash(dir) || StoreHash(dir) == StoreHash(filepath.Dir(dir)) {
		t.Error("a store has one hash whatever path leads to it, and two stores have two")
	}
}
