package commands

import (
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
)

// Unless the config sets agent.enabled: true the server runs in files-only
// mode: no hub at all, whatever the access rules and the allow flags say. Item
// operations work, and an item write goes to the main store file also when a
// worktree of the project holds an older copy of the item.
func TestServeFilesOnly(t *testing.T) {
	const off, unset = "agent:\n  enabled: false\n", "agent:\n  default_mode: act\n"
	tests := []struct {
		name   string
		config string
		args   []string
	}{
		{"loopback", off, nil},
		{"remote", off, []string{"--require-token"}},
		{"remote, allow flags", off, []string{"--require-token", "--allow-remote-agent", "--allow-remote-terminal"}},
		{"unset, loopback", unset, nil},
		{"unset, remote, allow flags", unset, []string{"--require-token", "--allow-remote-agent", "--allow-remote-terminal"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var worktree, leftover string
			var leftoverText []byte
			p := startServeProcessWith(t, func(project, home string) {
				git := func(args ...string) {
					args = append([]string{"-C", project, "-c", "user.name=t", "-c", "user.email=t@example.com"}, args...)
					if out, err := exec.Command("git", args...).CombinedOutput(); err != nil {
						t.Skipf("git %v: %v\n%s", args, err, out)
					}
				}
				write := func(path, text string) {
					if err := os.WriteFile(path, []byte(text), 0644); err != nil {
						t.Fatal(err)
					}
				}
				write(filepath.Join(project, ".lif.yml"), tt.config)
				// A committed item gives the worktree its own copy of it; the
				// item of the project moves on afterwards.
				item := filepath.Join(".lif", "old1--plan.md")
				write(filepath.Join(project, item), "---\ntitle: Older\nstatus: todo\n---\n")
				git("add", ".lif")
				git("commit", "-q", "-m", "item")
				worktree = filepath.Join(home, "existing", "probe")
				git("worktree", "add", "-q", "-b", "lif/probe", worktree, "main")
				write(filepath.Join(project, item), "---\ntitle: Newer\nstatus: todo\n---\n")
				// git prints the resolved path (on macOS /var is a link to /private/var).
				resolved, err := filepath.EvalSymlinks(worktree)
				if err != nil {
					t.Fatal(err)
				}
				worktree = resolved
				leftover = filepath.Join(worktree, item)
				if leftoverText, err = os.ReadFile(leftover); err != nil {
					t.Fatal(err)
				}
			}, tt.args...)

			// Startup lines: the worktree is named, the reason is files-only
			// mode, and the Terminal line is the last of them.
			for _, want := range []string{"[lif] Worktree probe (" + worktree + ") is ignored: files-only mode", "[lif] Agent: disabled (files-only mode", "[lif] Terminal: disabled (files-only mode"} {
				if !strings.Contains(p.log, want) {
					t.Errorf("startup log lacks %q:\n%s", want, p.log)
				}
			}
			if strings.Contains(p.log, "Add --allow-remote") {
				t.Errorf("startup log advises an allow flag in files-only mode:\n%s", p.log)
			}
			lines := strings.Split(strings.TrimSpace(p.log), "\n")
			if last := lines[len(lines)-1]; !strings.HasPrefix(last, "[lif] Terminal: ") {
				t.Errorf("last startup line = %q, want the Terminal line", last)
			}
			for _, flag := range []string{"--allow-remote-agent", "--allow-remote-terminal"} {
				if got := strings.Contains(p.log, flag+" has no effect"); got != slices.Contains(tt.args, flag) {
					t.Errorf("notice for %s = %v, want %v:\n%s", flag, got, slices.Contains(tt.args, flag), p.log)
				}
			}
			// The start names the setting that turns the hub on, and the
			// restart, once: on the Agent line.
			for _, line := range lines {
				if strings.Contains(line, hubOnHint) != strings.HasPrefix(line, "[lif] Agent: ") {
					t.Errorf("want the hint %q on the Agent line only, got line: %s", hubOnHint, line)
				}
			}
			if n := strings.Count(p.log, `under "agent:" in the config file and restart lif-serve`); n != 1 {
				t.Errorf("startup log names the setting and the restart %d times, want once:\n%s", n, p.log)
			}

			// Every hub mutation fails with the reason, terminal and run ones too.
			for _, q := range []string{
				`mutation { createWorktree(name: "x") { id } }`,
				`mutation { openInEditor(workspaceId: "probe") }`,
				`mutation { discardFileChange(filePath: "a", staged: false) }`,
				`mutation { sendAgentMessage(itemId: "x", message: "hi") }`,
				`mutation { startRun(workspaceId: "probe") }`,
				`mutation { stopRun(workspaceId: "probe") }`,
				`mutation { writeTerminalInput(sessionId: "s", data: "ls") }`,
			} {
				if resp := p.graphql(t, q); !strings.Contains(resp, "files-only mode") || !strings.Contains(resp, `under \"agent:\" in the config file and restart lif-serve`) {
					t.Errorf("%s: %s, want the files-only error", q, resp)
				}
			}
			for _, q := range []string{
				`subscription { worktreesChanged { id } }`,
				`subscription { agentSessionChanged(itemId: "x") { __typename } }`,
				`subscription { workspaceStatuses { __typename } }`,
			} {
				select {
				case msg := <-p.subscribe(t, q):
					if !strings.Contains(msg, "files-only mode") || !strings.Contains(msg, "agent.enabled") {
						t.Errorf("%s: %s, want the files-only error", q, msg)
					}
				case <-time.After(10 * time.Second):
					t.Errorf("%s: no answer", q)
				}
			}

			// Hub queries answer empty.
			if resp := p.graphql(t, `{ agentEnabled worktrees { id } fileChanges { path } workspacePort(workspaceId: "probe") }`); strings.TrimSpace(resp) != `{"data":{"agentEnabled":false,"worktrees":[],"fileChanges":[],"workspacePort":0}}` {
				t.Errorf("hub queries: %s, want the empty answers", resp)
			}

			// Routes: attachments and terminal answer 404, as does any other path
			// under /api/ without a route; the page of the UI still loads.
			for _, path := range []string{"/api/attachments/x/y.png", "/api/terminal", "/api/nothing"} {
				if status, _, _ := p.do(t, "GET", path, p.token, "", ""); status != http.StatusNotFound {
					t.Errorf("GET %s: status %d, want 404", path, status)
				}
			}
			if conn, _, err := p.dialWS(t, "/api/terminal", "http://"+p.host, p.token); err == nil {
				conn.Close(coderws.StatusNormalClosure, "")
				t.Errorf("the terminal websocket upgraded in files-only mode")
			}

			// Item operations work, and the update lands in the main store file.
			events := p.subscribeItems(t)
			resp := p.graphql(t, `mutation { createItem(input: {title: "Plan"}) { id } }`)
			var created struct {
				Data struct{ CreateItem struct{ ID string } }
			}
			if err := json.Unmarshal([]byte(resp), &created); err != nil || created.Data.CreateItem.ID == "" {
				t.Fatalf("createItem: %s (%v)", resp, err)
			}
			id := created.Data.CreateItem.ID
			select {
			case ev := <-events:
				if !strings.Contains(ev, id) {
					t.Errorf("itemChanged event %s, want one for %s", ev, id)
				}
			case <-time.After(10 * time.Second):
				t.Errorf("no itemChanged event after createItem")
			}
			// The item with the leftover copy: the server shows the project's
			// text, and the edit lands there and nowhere else.
			if resp := p.graphql(t, `{ item(id: "old1") { title } }`); !strings.Contains(resp, `"title":"Newer"`) {
				t.Errorf("item before the edit: %s, want the title of the project's store", resp)
			}
			if resp := p.graphql(t, `mutation { updateItem(id: "old1", input: {title: "Renamed"}) { title } }`); !strings.Contains(resp, `"title":"Renamed"`) {
				t.Errorf("updateItem: %s", resp)
			}
			// The file name follows the title, so the file is looked up again.
			if got, _ := os.ReadFile(p.itemFile(t, "old1")); !strings.Contains(string(got), "Renamed") {
				t.Errorf("main store file after updateItem:\n%s", got)
			}
			if got, _ := os.ReadFile(leftover); string(got) != string(leftoverText) {
				t.Errorf("the worktree copy changed:\n%s", got)
			}
			if files, _ := filepath.Glob(filepath.Join(worktree, ".lif", "*.md")); len(files) != 1 {
				t.Errorf("item files in the worktree after the edit: %v, want the leftover copy only", files)
			}
			if resp := p.graphql(t, `{ items { id title } }`); !strings.Contains(resp, id) {
				t.Errorf("items: %s, want %s", resp, id)
			}

			// The hub built nothing: no worktree directory under the home directory.
			if _, err := os.Stat(filepath.Join(p.home, ".lif")); !os.IsNotExist(err) {
				t.Errorf("files-only mode created %s/.lif (stat error %v)", p.home, err)
			}
		})
	}
}

// itemFile is the file of the item in the store of the test project.
func (p *serveProcess) itemFile(t *testing.T, id string) string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(p.project, ".lif", id+"*.md"))
	if err != nil || len(files) != 1 {
		t.Fatalf("item file of %s: %v, %v", id, files, err)
	}
	return files[0]
}
