package agent

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// TestFakeClaudeProcess is not a test. The claude that installFakeClaude writes
// runs it. It never reads stdin.
func TestFakeClaudeProcess(t *testing.T) {
	startsFile := os.Getenv("LIF_TEST_CLAUDE_STARTS_FILE")
	if startsFile == "" {
		t.Skip("only runs as the claude of the other tests")
	}
	f, err := os.OpenFile(startsFile, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteString("x")
	_ = f.Close()
	if os.Getenv("LIF_TEST_CLAUDE_EXITS") == "" {
		time.Sleep(30 * time.Second)
	}
}

// installFakeClaude puts a claude on PATH that runs TestFakeClaudeProcess. The
// returned function reports how many times it has started.
func installFakeClaude(t *testing.T) (starts func() int) {
	t.Helper()
	testBinary, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	name := "claude"
	script := fmt.Sprintf("#!/bin/sh\nexec '%s' -test.run='^TestFakeClaudeProcess$'\n", testBinary)
	if runtime.GOOS == "windows" {
		name = "claude.cmd"
		script = fmt.Sprintf("@\"%s\" -test.run=^^TestFakeClaudeProcess$\r\n", testBinary)
	}
	if err := os.WriteFile(filepath.Join(dir, name), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	startsFile := filepath.Join(dir, "starts")
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("LIF_TEST_CLAUDE_STARTS_FILE", startsFile)
	return func() int {
		data, _ := os.ReadFile(startsFile)
		return len(data)
	}
}

// waitUntil fails the test if cond is not true within 10 seconds.
func waitUntil(t *testing.T, what string, cond func() bool) {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); !cond(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting until %s", what)
		}
	}
}

func stopSession(t *testing.T, m *Manager, itemID string) {
	t.Helper()
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		_ = m.StopSession(itemID)
	}()
	waitUntil(t, "StopSession returns", func() bool {
		select {
		case <-stopped:
			return true
		default:
			return false
		}
	})
}

// A failed write of the first message used to leave spawnAndRun waiting for
// itself. The dead process stayed registered: the next message went to it, and
// StopSession never returned.
func TestFailedFirstWrite(t *testing.T) {
	const itemID = "lif-write"
	// More than a pipe holds, so the write blocks until claude reads or exits.
	message := strings.Repeat("x", 1<<20)

	tests := []struct {
		name  string
		exits string
		fail  func(t *testing.T, m *Manager)
	}{
		{"claude exits early", "1", func(t *testing.T, m *Manager) {
			waitUntil(t, "the dead process is gone", func() bool {
				m.mu.RLock()
				defer m.mu.RUnlock()
				return m.sessions[itemID].Status != StatusRunning && m.processes[itemID] == nil
			})
			s := m.GetSession(itemID)
			if s.Status != StatusError || !strings.Contains(s.Error, "send initial message") {
				t.Errorf("session = %s, %q, want the failed write as its error", s.Status, s.Error)
			}
		}},
		{"stopped during the write", "", func(t *testing.T, m *Manager) {
			stopSession(t, m, itemID)
			if s := m.GetSession(itemID); s.Status != StatusIdle || s.Error != "" {
				t.Errorf("session = %s, %q, want idle without an error", s.Status, s.Error)
			}
		}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			starts := installFakeClaude(t)
			t.Setenv("LIF_TEST_CLAUDE_EXITS", tt.exits)
			m := NewManager("", nil)
			workDir := t.TempDir()

			if err := m.SendMessage(itemID, workDir, message, nil); err != nil {
				t.Fatal(err)
			}
			waitUntil(t, "claude starts", func() bool { return starts() == 1 })
			tt.fail(t, m)

			t.Setenv("LIF_TEST_CLAUDE_EXITS", "")
			if err := m.SendMessage(itemID, workDir, "again", nil); err != nil {
				t.Fatalf("SendMessage() after the failed write: %v", err)
			}
			waitUntil(t, "a new claude starts", func() bool { return starts() == 2 })
			stopSession(t, m, itemID)
		})
	}
}
