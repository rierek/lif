//go:build windows

package agent

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

// TestClaudeChildProcess is not a test. The claude.cmd in
// these tests runs it as the command claude started.
func TestClaudeChildProcess(t *testing.T) {
	pidFile := os.Getenv("LIF_TEST_CHILD_PID_FILE")
	if pidFile == "" {
		t.Skip("only runs as a child of the other tests")
	}
	if os.Getenv("LIF_TEST_CHILD_IN_BETWEEN") != "" {
		// Start the child from here, and exit when claude's stdin closes.
		t.Setenv("LIF_TEST_CHILD_IN_BETWEEN", "")
		if err := exec.Command(os.Args[0], "-test.run=^TestClaudeChildProcess$").Start(); err != nil {
			t.Fatal(err)
		}
		_, _ = io.Copy(io.Discard, os.Stdin)
		return
	}
	// Rename, so that the parent never reads a half-written file.
	if err := os.WriteFile(pidFile+".tmp", []byte(strconv.Itoa(os.Getpid())), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(pidFile+".tmp", pidFile); err != nil {
		t.Fatal(err)
	}
	if os.Getenv("LIF_TEST_CHILD_BREAK_STREAM") != "" {
		// Wait for the parent to open this process, then send a line that is
		// longer than readOutput's buffer.
		for {
			if _, err := os.Stat(pidFile + ".go"); err == nil {
				break
			}
			time.Sleep(10 * time.Millisecond)
		}
		fmt.Println(strings.Repeat("x", 2*1024*1024))
	}
	time.Sleep(30 * time.Second)
}

// Process.Kill ends only claude on Windows, so the commands it had started kept
// running after a stop.
func TestStoppingClaudeEndsItsChildren(t *testing.T) {
	tests := []struct {
		name        string
		breakStream string
		stop        func(t *testing.T, m *Manager, pidFile string)
	}{
		{"kill", "", func(t *testing.T, m *Manager, _ string) {
			go func() { _ = m.StopSession("lif-tree") }()
		}},
		{"stop", "1", func(t *testing.T, _ *Manager, pidFile string) {
			if err := os.WriteFile(pidFile+".go", nil, 0o644); err != nil {
				t.Fatal(err)
			}
		}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			writeFakeClaude(t, dir)
			pidFile := filepath.Join(dir, "child.pid")
			t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
			t.Setenv("LIF_TEST_CHILD_PID_FILE", pidFile)
			t.Setenv("LIF_TEST_CHILD_BREAK_STREAM", tt.breakStream)

			m, session, _ := newStreamTestManager("lif-tree")
			session.WorkDir = t.TempDir()
			session.Messages = []Message{{Role: RoleUser, Content: "hi"}}
			exited := make(chan struct{})
			go func() {
				defer close(exited)
				m.spawnAndRun("lif-tree", session)
			}()

			child := openChild(t, pidFile)
			defer func() {
				_ = windows.TerminateProcess(child, 1)
				_ = windows.CloseHandle(child)
				<-exited
			}()

			tt.stop(t, m, pidFile)

			event, err := windows.WaitForSingleObject(child, 10_000)
			if err != nil {
				t.Fatal(err)
			}
			if event != windows.WAIT_OBJECT_0 {
				t.Fatal("the command claude started is still running after the stop")
			}
		})
	}
}

// The Store version of pwsh, and all that runs under it, starts outside claude's
// job. Creating the job after the child has started leaves the child outside too.
func TestProcessJobEndsChildrenOutsideTheJob(t *testing.T) {
	dir := t.TempDir()
	writeFakeClaude(t, dir)
	pidFile := filepath.Join(dir, "child.pid")
	t.Setenv("LIF_TEST_CHILD_PID_FILE", pidFile)

	cmd := exec.Command(filepath.Join(dir, "claude.cmd"))
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	child := openChild(t, pidFile)
	defer func() {
		_ = windows.TerminateProcess(child, 1)
		_ = windows.CloseHandle(child)
		_ = cmd.Wait()
	}()

	job, err := newProcessJob(cmd)
	if err != nil {
		t.Fatal(err)
	}
	job.close()

	event, err := windows.WaitForSingleObject(child, 10_000)
	if err != nil {
		t.Fatal(err)
	}
	if event != windows.WAIT_OBJECT_0 {
		t.Fatal("the child outside the job is still running after close")
	}
}

// Closing stdin can end the processes between claude and a child before close
// runs. The child can't be traced back to claude by then.
func TestKillEndsChildWhoseParentExitedFirst(t *testing.T) {
	dir := t.TempDir()
	writeFakeClaude(t, dir)
	pidFile := filepath.Join(dir, "child.pid")
	t.Setenv("LIF_TEST_CHILD_PID_FILE", pidFile)
	t.Setenv("LIF_TEST_CHILD_IN_BETWEEN", "1")

	cmd := exec.Command(filepath.Join(dir, "claude.cmd"))
	stdin, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	child := openChild(t, pidFile)
	defer func() {
		_ = windows.TerminateProcess(child, 1)
		_ = windows.CloseHandle(child)
	}()

	// The child already runs, so it stays outside the job.
	job, err := newProcessJob(cmd)
	if err != nil {
		t.Fatal(err)
	}
	proc := &runningProcess{cmd: cmd, stdin: stdin, job: job, done: make(chan struct{})}
	go func() {
		_ = cmd.Wait()
		job.close()
		close(proc.done)
	}()
	proc.kill()

	event, err := windows.WaitForSingleObject(child, 10_000)
	if err != nil {
		t.Fatal(err)
	}
	if event != windows.WAIT_OBJECT_0 {
		t.Fatal("the child is still running after kill")
	}
}

func TestHasParent(t *testing.T) {
	if !hasParent(windows.CurrentProcess(), uint32(os.Getppid())) {
		t.Error("hasParent() = false for the parent")
	}
	if hasParent(windows.CurrentProcess(), uint32(os.Getpid())) {
		t.Error("hasParent() = true for a process that is not the parent")
	}
}

// writeFakeClaude writes a claude.cmd that runs TestClaudeChildProcess.
func writeFakeClaude(t *testing.T, dir string) {
	t.Helper()
	script := fmt.Sprintf("@\"%s\" -test.run=^^TestClaudeChildProcess$\r\n", os.Args[0])
	if err := os.WriteFile(filepath.Join(dir, "claude.cmd"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
}

// openChild waits for the child to write its PID and opens it. The handle keeps
// the PID from being reused.
func openChild(t *testing.T, pidFile string) windows.Handle {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for {
		data, err := os.ReadFile(pidFile)
		if err == nil {
			pid, err := strconv.ParseUint(string(data), 10, 32)
			if err != nil {
				t.Fatal(err)
			}
			child, err := windows.OpenProcess(windows.SYNCHRONIZE|windows.PROCESS_TERMINATE, false, uint32(pid))
			if err != nil {
				t.Fatal(err)
			}
			return child
		}
		if time.Now().After(deadline) {
			t.Fatalf("the child never started: %v", err)
		}
		time.Sleep(10 * time.Millisecond)
	}
}
