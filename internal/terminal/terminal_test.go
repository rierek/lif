package terminal

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	gopty "github.com/aymanbagabas/go-pty"
)

// testOverallBudget bounds the total wait. No inactivity timer: the first
// chunk (echo of the typed line) arrives at once, the marker only after
// shell evaluation, so a gap timer would race exactly that.
const testOverallBudget = 20 * time.Second

// waitForMarker collects chunks from output until they contain marker,
// bounded only by testOverallBudget. If done is non-nil and fires
// first, the marker is checked against whatever was collected before
// failing. Fails the test via t.Fatalf on timeout or premature session end.
func waitForMarker(t *testing.T, output <-chan []byte, done <-chan struct{}, marker string) []byte {
	t.Helper()

	overall := time.NewTimer(testOverallBudget)
	defer overall.Stop()

	var collected []byte
	for {
		select {
		case data := <-output:
			collected = append(collected, data...)
			if containsSubstring(collected, marker) {
				return collected
			}

		case <-done:
			if containsSubstring(collected, marker) {
				return collected
			}
			t.Fatalf("session ended without expected output; got: %q", string(collected))

		case <-overall.C:
			t.Fatalf("timed out waiting for output (overall budget); collected: %q", string(collected))
		}
	}
}

func TestRingBufferBasic(t *testing.T) {
	rb := NewRingBuffer(8)

	rb.Write([]byte("hello"))
	got := string(rb.Bytes())
	if got != "hello" {
		t.Fatalf("expected %q, got %q", "hello", got)
	}
}

func TestRingBufferWrap(t *testing.T) {
	rb := NewRingBuffer(8)

	rb.Write([]byte("abcdefgh")) // fills exactly
	rb.Write([]byte("ij"))       // wraps: should be "cdefghij"

	got := string(rb.Bytes())
	if got != "cdefghij" {
		t.Fatalf("expected %q, got %q", "cdefghij", got)
	}
}

func TestRingBufferOverflow(t *testing.T) {
	rb := NewRingBuffer(4)

	// Write more than capacity in a single call
	rb.Write([]byte("abcdefgh"))
	got := string(rb.Bytes())
	if got != "efgh" {
		t.Fatalf("expected %q, got %q", "efgh", got)
	}
}

func TestRingBufferEmpty(t *testing.T) {
	rb := NewRingBuffer(8)
	if rb.Bytes() != nil {
		t.Fatal("expected nil for empty buffer")
	}
}

func TestManagerCreateAndClose(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess, err := mgr.Create("test-1", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	if sess == nil {
		t.Fatal("session is nil")
	}

	// Verify we can get the session
	got := mgr.Get("test-1")
	if got != sess {
		t.Fatal("Get returned different session")
	}

	// Close should remove it
	mgr.Close("test-1")
	if mgr.Get("test-1") != nil {
		t.Fatal("session still exists after Close")
	}
}

func TestManagerCreateReplacesExisting(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess1, err := mgr.Create("test-replace", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("first Create failed: %v", err)
	}

	sess2, err := mgr.Create("test-replace", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("second Create failed: %v", err)
	}

	if sess1 == sess2 {
		t.Fatal("expected different session objects")
	}

	got := mgr.Get("test-replace")
	if got != sess2 {
		t.Fatal("Get should return the new session")
	}
}

func TestSessionResize(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess, err := mgr.Create("test-resize", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	if err := sess.Resize(120, 40); err != nil {
		t.Fatalf("Resize failed: %v", err)
	}
}

// resizePty is a pty that only counts Resize calls and closes.
type resizePty struct {
	gopty.Pty
	resized int
}

func (p *resizePty) Resize(int, int) error { p.resized++; return nil }
func (p *resizePty) Close() error          { return nil }

// On Windows a resize after the pseudo console is closed would use a freed
// handle, so Resize must not reach the pty then.
func TestSessionResizeAfterClose(t *testing.T) {
	p := &resizePty{}
	s := &Session{pty: p}
	if err := s.Resize(100, 30); err != nil || p.resized != 1 {
		t.Fatalf("Resize before close: err %v, %d resizes; want nil, 1", err, p.resized)
	}
	s.closePty()
	if err := s.Resize(120, 40); err != nil || p.resized != 1 {
		t.Fatalf("Resize after close: err %v, %d resizes; want nil, 1", err, p.resized)
	}
}

func TestSessionWriteAndAttach(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess, err := mgr.Create("test-io", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Attach to receive output
	_, output := sess.Attach()

	// Write a command to the PTY
	_, err = sess.Write([]byte("echo hello\n"))
	if err != nil {
		t.Fatalf("Write failed: %v", err)
	}

	// Read output via the attached channel
	select {
	case data := <-output:
		if len(data) == 0 {
			t.Error("received empty data")
		}
	case <-time.After(testOverallBudget):
		t.Fatal("timed out waiting for output")
	}
}

func TestSessionScrollback(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess, err := mgr.Create("test-scrollback", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Write a command and wait for output
	_, output := sess.Attach()
	_, _ = sess.Write([]byte("echo scrollback-test\n"))

	// Wait for some output
	select {
	case <-output:
	case <-time.After(testOverallBudget):
		t.Fatal("timed out waiting for output")
	}

	// Detach and reattach — scrollback should contain the output
	sess.Detach(output)
	scrollback, _ := sess.Attach()

	if len(scrollback) == 0 {
		t.Fatal("expected non-empty scrollback after reattach")
	}
}

func TestGetOrCreateReusesAliveSession(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess1, reconnected, err := mgr.GetOrCreate("test-reuse", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("first GetOrCreate failed: %v", err)
	}
	if reconnected {
		t.Fatal("first call should not be a reconnection")
	}

	sess2, reconnected, err := mgr.GetOrCreate("test-reuse", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("second GetOrCreate failed: %v", err)
	}
	if !reconnected {
		t.Fatal("second call should be a reconnection")
	}
	if sess1 != sess2 {
		t.Fatal("expected same session object on reconnection")
	}
}

func TestGetOrCreateReplacesDeadSession(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess1, _, err := mgr.GetOrCreate("test-dead", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("first GetOrCreate failed: %v", err)
	}

	// Kill the shell process to simulate death
	sess1.Close()

	// Wait for done channel to close
	select {
	case <-sess1.Done():
	case <-time.After(testOverallBudget):
		t.Fatal("timed out waiting for session to die")
	}

	sess2, reconnected, err := mgr.GetOrCreate("test-dead", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("second GetOrCreate failed: %v", err)
	}
	if reconnected {
		t.Fatal("should not reconnect to dead session")
	}
	if sess1 == sess2 {
		t.Fatal("expected different session after dead replacement")
	}
}

func TestSessionAlive(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess, err := mgr.Create("test-alive", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	if !sess.Alive() {
		t.Fatal("new session should be alive")
	}

	sess.Close()

	// Wait for done
	select {
	case <-sess.Done():
	case <-time.After(testOverallBudget):
		t.Fatal("timed out waiting for done")
	}

	if sess.Alive() {
		t.Fatal("closed session should not be alive")
	}
}

func TestManagerShutdown(t *testing.T) {
	mgr := NewManager(nil)

	_, err := mgr.Create("test-shutdown-1", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}
	_, err = mgr.Create("test-shutdown-2", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	mgr.Shutdown()

	if mgr.Get("test-shutdown-1") != nil {
		t.Fatal("session 1 still exists after Shutdown")
	}
	if mgr.Get("test-shutdown-2") != nil {
		t.Fatal("session 2 still exists after Shutdown")
	}
}

func TestEnvFuncInjection(t *testing.T) {
	mgr := NewManager(func(sessionID string) []string {
		return []string{"BEANS_WORKSPACE_PORT=44000"}
	})
	defer mgr.Shutdown()

	sess, err := mgr.Create("test-env", os.TempDir(), 80, 24)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Attach and ask the shell to echo the env var
	_, output := sess.Attach()
	_, err = sess.Write([]byte("echo PORT=" + envRef("BEANS_WORKSPACE_PORT") + enter))
	if err != nil {
		t.Fatalf("Write failed: %v", err)
	}

	waitForMarker(t, output, nil, "PORT=44000")
}

// enter is what a terminal sends for the Enter key. Unix ptys turn \r into
// \n, but PSReadLine reads a bare \n as Ctrl+J, which adds a line instead.
var enter = "\n"

func init() {
	if runtime.GOOS == "windows" {
		enter = "\r"
	}
}

// envRef returns how the session shell reads the environment variable name.
func envRef(name string) string {
	if runtime.GOOS != "windows" {
		return "$" + name
	}
	return "$env:" + name
}

// The Windows shell must be an absolute path even with an empty PATH and
// SystemRoot: go-pty looks a bare name up in the repository.
func TestDefaultShellIsAbsoluteOnWindows(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("the default shell comes from $SHELL here")
	}
	t.Setenv("PATH", "")
	t.Setenv("SystemRoot", "")
	sh := defaultShell()
	if !filepath.IsAbs(sh) || !strings.EqualFold(filepath.Base(sh), "powershell.exe") {
		t.Fatalf("defaultShell() = %q, want an absolute path to powershell.exe", sh)
	}
	if _, err := os.Stat(sh); err != nil {
		t.Fatal(err)
	}
}

func containsSubstring(data []byte, sub string) bool {
	return len(data) >= len(sub) && strings.Contains(string(data), sub)
}

func TestCreateWithCommand(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	// Run a simple command that exits
	sess, err := mgr.CreateWithCommand("test-cmd", os.TempDir(), 80, 24, "echo cmd-output")
	if err != nil {
		t.Fatalf("CreateWithCommand failed: %v", err)
	}

	_, output := sess.Attach()

	// Collect output until the command finishes
	waitForMarker(t, output, sess.Done(), "cmd-output")
}

func TestCreateWithCommandExits(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	// Run a command that exits immediately
	sess, err := mgr.CreateWithCommand("test-cmd-exit", os.TempDir(), 80, 24, "exit 0")
	if err != nil {
		t.Fatalf("CreateWithCommand failed: %v", err)
	}

	// The session should become dead after the command exits
	select {
	case <-sess.Done():
		// Success — command exited and session closed
	case <-time.After(testOverallBudget):
		t.Fatal("timed out waiting for command to exit")
	}

	if sess.Alive() {
		t.Fatal("session should not be alive after command exits")
	}
}

func TestCreateWithCommandReplacesExisting(t *testing.T) {
	mgr := NewManager(nil)
	defer mgr.Shutdown()

	sess1, err := mgr.CreateWithCommand("test-cmd-replace", os.TempDir(), 80, 24, "sleep 60")
	if err != nil {
		t.Fatalf("first CreateWithCommand failed: %v", err)
	}

	sess2, err := mgr.CreateWithCommand("test-cmd-replace", os.TempDir(), 80, 24, "sleep 60")
	if err != nil {
		t.Fatalf("second CreateWithCommand failed: %v", err)
	}

	if sess1 == sess2 {
		t.Fatal("expected different session objects")
	}

	got := mgr.Get("test-cmd-replace")
	if got != sess2 {
		t.Fatal("Get should return the new session")
	}
}

func TestCreateWithCommandEnvFunc(t *testing.T) {
	mgr := NewManager(func(sessionID string) []string {
		return []string{"TEST_PORT=12345"}
	})
	defer mgr.Shutdown()

	sess, err := mgr.CreateWithCommand("test-cmd-env", os.TempDir(), 80, 24, "echo PORT="+envRef("TEST_PORT"))
	if err != nil {
		t.Fatalf("CreateWithCommand failed: %v", err)
	}

	_, output := sess.Attach()

	waitForMarker(t, output, sess.Done(), "PORT=12345")
}
