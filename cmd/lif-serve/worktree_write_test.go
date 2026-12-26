package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rierek/lif/internal/gittest"
)

// underTest makes this test binary run as lif-serve.
const underTest = "LIF_SERVE_UNDER_TEST"

func TestMain(m *testing.M) {
	if os.Getenv(underTest) != "" {
		main()
		return
	}
	// Not above: the server under test keeps the GIT_* set for it.
	gittest.ClearEnv()
	os.Exit(m.Run())
}

// server is a running lif-serve over a project of its own.
type server struct {
	t       *testing.T
	url     string
	project string
	log     syncBuffer // the process writes it while a test reads
	refused string     // the message of the last document that failed
}

// syncBuffer is a bytes.Buffer for one writing and one reading goroutine.
type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *syncBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

// startServer commits a store with one item, and the store files of more by
// name, to a new repository and serves it.
func startServer(t *testing.T, more map[string]string) *server {
	t.Helper()
	// The nix build of lif-serve runs its tests without git.
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git is not in PATH")
	}
	home := t.TempDir() // the worktrees live below it
	s := &server{t: t, project: filepath.Join(t.TempDir(), "project")}
	env := append(os.Environ(), "HOME="+home, "USERPROFILE="+home, "XDG_CONFIG_HOME="+home, "GIT_CONFIG_NOSYSTEM=1", "LIF_NO_HOOKS=1", underTest+"=1",
		"GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@example.com", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@example.com")
	s.write(filepath.Join(s.project, ".lif.yml"), "lif:\n  path: .lif\n  prefix: e2e-\nagent:\n  enabled: true\n")
	s.write(filepath.Join(s.project, ".lif", "e2e-ln01--linked.md"), "---\ntitle: Linked\nstatus: todo\ntype: task\n---\n\nbody\n")
	for name, content := range more {
		s.write(filepath.Join(s.project, ".lif", name), content)
	}
	for _, args := range [][]string{{"init", "-q", "-b", "main"}, {"add", "-A"}, {"commit", "-qm", "init"}} {
		cmd := exec.Command("git", args...)
		cmd.Dir, cmd.Env = s.project, env
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}

	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := l.Addr().(*net.TCPAddr).Port
	_ = l.Close()
	s.url = fmt.Sprintf("http://127.0.0.1:%d/api/graphql", port)

	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(exe, "--port", fmt.Sprint(port))
	cmd.Dir, cmd.Env, cmd.Stdout, cmd.Stderr = s.project, env, &s.log, &s.log
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		if t.Failed() {
			t.Log(s.log.String())
		}
	})
	s.until("the server answers", func() bool {
		res, err := http.Post(s.url, "application/json", strings.NewReader(`{"query":"{ projectName }"}`))
		if err != nil {
			return false
		}
		_ = res.Body.Close()
		return res.StatusCode == http.StatusOK
	})
	return s
}

func (s *server) write(path, content string) {
	s.t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		s.t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		s.t.Fatal(err)
	}
}

func (s *server) read(path string) string {
	s.t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		s.t.Fatal(err)
	}
	return string(content)
}

func (s *server) until(what string, done func() bool) {
	s.t.Helper()
	for deadline := time.Now().Add(20 * time.Second); !done(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			s.t.Fatalf("timed out waiting until %s", what)
		}
	}
}

// gql runs a document and returns its data and the code of its first error.
func (s *server) gql(query string, data any) (code string) {
	s.t.Helper()
	body, err := json.Marshal(map[string]string{"query": query})
	if err != nil {
		s.t.Fatal(err)
	}
	res, err := http.Post(s.url, "application/json", bytes.NewReader(body))
	if err != nil {
		s.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		s.t.Fatal(err)
	}
	var answer struct {
		Data   json.RawMessage
		Errors []struct {
			Message    string
			Extensions struct{ Code string }
		}
	}
	if err := json.Unmarshal(raw, &answer); err != nil {
		s.t.Fatalf("%s: %v", raw, err)
	}
	if len(answer.Errors) > 0 {
		s.refused = answer.Errors[0].Message
		s.t.Logf("%s", s.refused)
		return answer.Errors[0].Extensions.Code
	}
	if data != nil {
		if err := json.Unmarshal(answer.Data, data); err != nil {
			s.t.Fatal(err)
		}
	}
	return ""
}

type served struct{ Body, Etag string }

func (s *server) item() served {
	s.t.Helper()
	var data struct{ Item served }
	if code := s.gql(`{ item(id: "e2e-ln01") { body etag } }`, &data); code != "" {
		s.t.Fatal(code)
	}
	return data.Item
}

// A change of the main file of a linked item leaves the worktree's version on
// show: a save with the etag a client holds from before goes into the worktree,
// which keeps its text, and so does the delete.
func TestWriteOfALinkedItemOnARunningServer(t *testing.T) {
	s := startServer(t, nil)
	var created struct{ CreateWorktree struct{ Path string } }
	if code := s.gql(`mutation { createWorktree(name: "wt") { path } }`, &created); code != "" {
		t.Fatal(code)
	}
	mainFile := filepath.Join(s.project, ".lif", "e2e-ln01--linked.md")
	worktreeFile := filepath.Join(created.CreateWorktree.Path, ".lif", "e2e-ln01--linked.md")

	s.write(worktreeFile, s.read(worktreeFile)+"text of the worktree\n")
	s.until("the watcher shows the worktree file", func() bool { return strings.Contains(s.item().Body, "text of the worktree") })
	held := s.item().Etag
	s.write(mainFile, s.read(mainFile)+"changed in main\n")
	// The main watcher has taken the change once it shows a file written after it.
	s.write(filepath.Join(s.project, ".lif", "e2e-ot01--later.md"), "---\ntitle: Later\nstatus: todo\n---\n")
	s.until("the watcher shows the later file", func() bool {
		var data struct{ Item *served }
		return s.gql(`{ item(id: "e2e-ot01") { body etag } }`, &data) == "" && data.Item != nil
	})
	if body := s.item().Body; !strings.Contains(body, "text of the worktree") || strings.Contains(body, "changed in main") {
		t.Errorf("after a change of the main file the body is %q, want the worktree's", body)
	}

	if code := s.gql(fmt.Sprintf(`mutation { updateItem(id: "e2e-ln01", input: {priority: "high", ifMatch: %q}) { etag } }`, held), nil); code != "" {
		t.Fatalf("save with the held etag: %s", code)
	}
	if got := s.read(worktreeFile); !strings.Contains(got, "text of the worktree") || !strings.Contains(got, "priority: high") {
		t.Errorf("worktree file = %q, want its text and the save", got)
	}

	if code := s.gql(fmt.Sprintf(`mutation { deleteItem(id: "e2e-ln01", ifMatch: %q) }`, s.item().Etag), nil); code != "" {
		t.Fatalf("delete: %s", code)
	}
	if _, err := os.Stat(mainFile); !os.IsNotExist(err) {
		t.Errorf("main file after the delete: %v, want none", err)
	}
}
