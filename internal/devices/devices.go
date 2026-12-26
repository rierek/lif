// Package devices keeps the sign-ins of the browsers that use a lif-serve
// which asks for an access token: one record per browser, each with its own
// secret, so that one device can be locked out without touching the others.
//
// The list lives in a private file of this machine, never in the project, and
// holds only hashes of the secrets. Every lif-serve on the same store shares
// it; a server whose access token is new at every start keeps its list in
// memory instead.
package devices

import (
	"cmp"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/rierek/lif/internal/filelock"
	"github.com/rierek/lif/pkg/config"
)

const (
	// Lifetime is how long a device stays signed in after its last use.
	Lifetime = 30 * 24 * time.Hour

	// maxDevices caps the records of one file (see makeRoom).
	maxDevices = 100

	// saveUseAfter is how old the last use in the file may get before a new use
	// is written.
	saveUseAfter = time.Hour

	// checkSocketEvery is the interval at which an open socket counts as a use
	// and is checked against a removal by another process.
	checkSocketEvery = time.Minute

	// lockWait bounds the wait for another process that writes the file. The
	// note of a use must not hold up a request, and may come later.
	lockWait    = 5 * time.Second
	useLockWait = 200 * time.Millisecond
)

var (
	// ErrUnknown is returned by Remove for a device that is not in the list.
	ErrUnknown = errors.New("no such device")
	// ErrNotSaved is wrapped by the error of a change that the file did not take.
	ErrNotSaved = errors.New("failed to save the device list")
)

// Device is a signed-in browser.
type Device struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Manager  bool      `json:"manager"` // signed in with the access token: may pair and remove devices
	Created  time.Time `json:"created"`
	LastUsed time.Time `json:"lastUsed"`

	Connected bool `json:"-"` // a socket of this device is open (see Track)
}

// record is a device as the file holds it.
type record struct {
	Device
	Secret string `json:"secret"` // SHA-256 of the secret in the cookie
	Key    string `json:"key"`    // the access token the sign-in belongs to (see tokenKey)

	saved time.Time // LastUsed in the file, which lags behind
}

type deviceFile struct {
	Store   string   `json:"store"` // for a person who reads the file
	Devices []record `json:"devices"`
}

// socket is an open connection of a device.
type socket struct {
	end  func()
	done chan struct{}
}

// Store is the device list of one lif store.
type Store struct {
	path  string // empty: the list lives in memory only
	store string
	key   string
	now   func() time.Time
	check time.Duration // checkSocketEvery

	mu      sync.Mutex
	records []record
	seen    fs.FileInfo // the file records was read from; nil without one
	sockets map[string]map[*socket]struct{}
}

// StoreHash names a lif store on this machine: the SHA-256 of its path with
// the symlinks resolved, in hex.
func StoreHash(storeRoot string) string {
	sum := sha256.Sum256([]byte(resolve(storeRoot)))
	return hex.EncodeToString(sum[:])
}

func resolve(path string) string {
	if abs, err := filepath.Abs(path); err == nil {
		path = abs
	}
	if resolved, err := filepath.EvalSymlinks(path); err == nil {
		path = resolved
	}
	return path
}

// File is the device file of the lif store at storeRoot, under ~/.lif.
func File(storeRoot string) (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrNotSaved, err)
	}
	return filepath.Join(home, config.HomeDir, "devices", StoreHash(storeRoot)[:16]+".json"), nil
}

// Open returns the device list of the lif store at storeRoot, kept in the file
// at path, or in memory when path is empty. Only sign-ins made under the same
// access token count: a new token signs every device out for good, so their
// records leave the file here. A file that other users can read, or that does
// not parse, is an error, and so is one that cannot be written (ErrNotSaved).
func Open(path, storeRoot, token string) (*Store, error) {
	return openAt(path, storeRoot, token, wallClock)
}

func openAt(path, storeRoot, token string, now func() time.Time) (*Store, error) {
	s := &Store{
		path:    path,
		store:   resolve(storeRoot),
		key:     tokenKey(token),
		now:     now,
		check:   checkSocketEvery,
		sockets: map[string]map[*socket]struct{}{},
	}
	if path == "" {
		return s, nil
	}
	// Written also when nothing changes: a list that cannot be saved must show
	// at the start, not at the first sign-in.
	err := s.update(lockWait, func(records []record) ([]record, error) {
		return slices.DeleteFunc(records, func(r record) bool { return r.Key != s.key }), nil
	})
	if err != nil {
		return nil, err
	}
	return s, nil
}

// wallClock is the time without the monotonic clock, which stands still while
// the computer sleeps: a lifetime goes on.
func wallClock() time.Time { return time.Now().UTC().Round(0) }

// tokenKey marks the records of one access token without giving it away.
func tokenKey(token string) string {
	mac := hmac.New(sha256.New, []byte(token))
	mac.Write([]byte("lif-serve device session"))
	return hex.EncodeToString(mac.Sum(nil)[:8])
}

func hashSecret(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

// Persistent reports whether the sign-ins survive the process.
func (s *Store) Persistent() bool { return s.path != "" }

// SignIn adds a device and returns the value of its cookie, the only copy of
// its secret. When the file cannot be written nobody is signed in.
func (s *Store) SignIn(name string, manager bool) (cookie string, d Device, err error) {
	random := make([]byte, 8+32)
	if _, err := rand.Read(random); err != nil {
		return "", Device{}, err
	}
	secret := base64.RawURLEncoding.EncodeToString(random[8:])
	now := s.now()
	d = Device{ID: hex.EncodeToString(random[:8]), Name: name, Manager: manager, Created: now, LastUsed: now}

	s.mu.Lock()
	defer s.mu.Unlock()
	err = s.update(lockWait, func(records []record) ([]record, error) {
		return append(s.makeRoom(records), record{Device: d, Secret: hashSecret(secret), Key: s.key}), nil
	})
	if err != nil {
		return "", Device{}, err
	}
	return d.ID + "." + secret, d, nil
}

// Check returns the device a cookie value belongs to, and counts as a use.
func (s *Store) Check(cookie string) (Device, bool) {
	id, secret, _ := strings.Cut(cookie, ".")
	hash := hashSecret(secret)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	i := s.find(id)
	if i < 0 || subtle.ConstantTimeCompare([]byte(hash), []byte(s.records[i].Secret)) != 1 {
		return Device{}, false
	}
	d := s.records[i].Device
	return d, s.use(id)
}

// Track names an open connection of a device: end runs once the device is
// removed or its sign-in has expired. The caller calls stop when the
// connection is over.
func (s *Store) Track(id string, end func()) (stop func()) {
	sock := &socket{end: end, done: make(chan struct{})}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	if s.find(id) < 0 { // removed since the caller checked the cookie
		go end()
		return func() {}
	}
	if s.sockets[id] == nil {
		s.sockets[id] = map[*socket]struct{}{}
	}
	s.sockets[id][sock] = struct{}{}
	go s.watch(id, sock)
	return sync.OnceFunc(func() {
		close(sock.done)
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.sockets[id], sock)
		if len(s.sockets[id]) == 0 {
			delete(s.sockets, id)
		}
	})
}

// watch counts an open socket as a use of its device, and ends it when another
// process removed the device.
func (s *Store) watch(id string, sock *socket) {
	ticker := time.NewTicker(s.check)
	defer ticker.Stop()
	for {
		select {
		case <-sock.done:
			return
		case <-ticker.C:
		}
		s.mu.Lock()
		s.refresh()
		alive := s.use(id)
		s.mu.Unlock()
		if !alive {
			sock.end()
			return
		}
	}
}

// Remove signs a device out: first in the file, then its sockets end. When the
// file cannot be written the device stays signed in.
func (s *Store) Remove(id string) error {
	s.mu.Lock()
	err := s.update(lockWait, func(records []record) ([]record, error) {
		i := slices.IndexFunc(records, func(r record) bool { return r.ID == id && r.Key == s.key })
		if i < 0 {
			return nil, ErrUnknown
		}
		return slices.Delete(records, i, i+1), nil
	})
	var ends []func()
	if err == nil || errors.Is(err, ErrUnknown) {
		for sock := range s.sockets[id] {
			ends = append(ends, sock.end)
		}
	}
	s.mu.Unlock()
	for _, end := range ends {
		end()
	}
	return err
}

// List returns the signed-in devices, the oldest first.
func (s *Store) List() []Device {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	list := []Device{}
	for _, r := range s.records {
		if s.valid(r) {
			r.Connected = len(s.sockets[r.ID]) > 0
			list = append(list, r.Device)
		}
	}
	slices.SortStableFunc(list, func(a, b Device) int { return a.Created.Compare(b.Created) })
	return list
}

func (s *Store) expired(r record) bool { return !s.now().Before(r.LastUsed.Add(Lifetime)) }

func (s *Store) valid(r record) bool { return r.Key == s.key && !s.expired(r) }

// Has reports whether a device is signed in. It does not count as a use.
func (s *Store) Has(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	return s.find(id) >= 0
}

// find returns the index of the valid record with this ID, or -1.
func (s *Store) find(id string) int {
	return slices.IndexFunc(s.records, func(r record) bool { return r.ID == id && s.valid(r) })
}

// use notes that a device is in use and reports whether it is still signed in.
// Memory holds every use, the file one per saveUseAfter. A failed write is
// logged and tried again after that time; until then only this process knows of
// the use.
func (s *Store) use(id string) bool {
	i := s.find(id)
	if i < 0 {
		return false
	}
	now := s.now()
	s.records[i].LastUsed = now
	if age := now.Sub(s.records[i].saved); age >= 0 && age < saveUseAfter {
		return true
	}
	// update takes the newer uses from memory along, and never adds a record.
	if err := s.update(useLockWait, func(records []record) ([]record, error) { return records, nil }); err != nil {
		log.Printf("[lif] warning: the last use of a device was not saved: %v", err)
	}
	if i = s.find(id); i < 0 {
		return false // another process removed it
	}
	s.records[i].saved = now
	return true
}

// refresh reads the file again when another process changed it. A list that
// cannot be read signs nobody in.
func (s *Store) refresh() {
	if s.path == "" {
		return
	}
	info, err := os.Stat(s.path)
	if err == nil && s.seen != nil && os.SameFile(info, s.seen) && info.ModTime().Equal(s.seen.ModTime()) && info.Size() == s.seen.Size() {
		return
	}
	if err := s.load(); err != nil {
		log.Printf("[lif] warning: no device is signed in: %v", err)
	}
}

// load reads the file. Without one the list is empty, and so it is after an
// error, until the next try. A use that is newer in memory than in the file is
// kept. One in the future, from a clock that was wrong, counts as now.
func (s *Store) load() error {
	if s.path == "" {
		return nil
	}
	old := s.records
	s.records, s.seen = nil, nil
	info, err := os.Stat(s.path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("failed to read the device list: %w", err)
	}
	// Windows has no such modes.
	if perm := info.Mode().Perm(); runtime.GOOS != "windows" && perm&0o077 != 0 {
		return fmt.Errorf("device list %s is accessible by other users (mode %04o); run chmod 600 %s", s.path, perm, s.path)
	}
	data, err := os.ReadFile(s.path)
	if err != nil {
		return fmt.Errorf("failed to read the device list: %w", err)
	}
	s.seen = info // also when it does not parse: that is reported once per change
	var file deviceFile
	if err := json.Unmarshal(data, &file); err != nil {
		return fmt.Errorf("device list %s: %w (delete the file to sign every device out)", s.path, err)
	}
	for i := range file.Devices {
		r := &file.Devices[i]
		r.saved = r.LastUsed
		if j := slices.IndexFunc(old, func(o record) bool { return o.ID == r.ID }); j >= 0 && old[j].LastUsed.After(r.LastUsed) {
			r.LastUsed = old[j].LastUsed
		}
		if now := s.now(); r.LastUsed.After(now) {
			r.LastUsed = now
		}
	}
	s.records = file.Devices
	return nil
}

// update applies change to the list and saves it. With a file it runs under a
// lock on what the file holds now, so that two processes do not lose each
// other's change. An error leaves the list as it was.
func (s *Store) update(wait time.Duration, change func([]record) ([]record, error)) error {
	if s.path != "" {
		if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
			return fmt.Errorf("%w: %w", ErrNotSaved, err)
		}
		lockPath := s.path + ".lock"
		f, err := os.OpenFile(lockPath, os.O_RDONLY|os.O_CREATE, 0o600)
		if err != nil {
			return fmt.Errorf("%w: %w", ErrNotSaved, err)
		}
		f.Close()
		lock, err := filelock.Acquire(lockPath, wait)
		if errors.Is(err, filelock.ErrTimeout) { // held by another server, not a file that takes no change
			return fmt.Errorf("%s: %w", lockPath, err)
		}
		if err != nil {
			return fmt.Errorf("%w: %w", ErrNotSaved, err)
		}
		defer lock.Release()
		if err := s.load(); err != nil {
			return err
		}
	}
	records, err := change(slices.Clone(s.records))
	if err != nil {
		return err
	}
	records = slices.DeleteFunc(records, s.expired)
	if s.path != "" {
		if s.seen, err = s.write(records); err != nil {
			return fmt.Errorf("%w: %w", ErrNotSaved, err)
		}
	}
	for i := range records {
		records[i].saved = records[i].LastUsed
	}
	s.records = records
	return nil
}

// makeRoom drops what a new record above maxDevices takes the place of: the
// expired records, then managers that were never used after their sign-in, as
// the printed address leaves them behind when the cookie is not kept, then the
// longest unused.
func (s *Store) makeRoom(records []record) []record {
	records = slices.DeleteFunc(records, s.expired)
	if len(records) < maxDevices {
		return records
	}
	unused := func(r record) int {
		if r.Manager && r.LastUsed.Equal(r.Created) {
			return 1
		}
		return 0
	}
	slices.SortStableFunc(records, func(a, b record) int {
		return cmp.Or(cmp.Compare(unused(a), unused(b)), b.LastUsed.Compare(a.LastUsed), b.Created.Compare(a.Created))
	})
	return records[:maxDevices-1]
}

// write replaces the file through a temp file in the same directory and a
// rename, so a reader never sees half a file. The file is private (0600).
func (s *Store) write(records []record) (fs.FileInfo, error) {
	data, err := json.MarshalIndent(deviceFile{Store: s.store, Devices: records}, "", "  ")
	if err != nil {
		return s.seen, err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), filepath.Base(s.path)+".*.tmp") // created with mode 0600
	if err != nil {
		return s.seen, err
	}
	defer os.Remove(tmp.Name()) // a no-op after the rename
	_, err = tmp.Write(data)
	if err == nil {
		err = tmp.Sync() // a crash must not leave an empty list, which would stop the next start
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(tmp.Name(), s.path)
	}
	if err != nil {
		return s.seen, err
	}
	info, err := os.Stat(s.path)
	if err != nil {
		return nil, nil // written, then taken away: the next refresh reads again
	}
	return info, nil
}
