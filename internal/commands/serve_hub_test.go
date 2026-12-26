package commands

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/rierek/lif/internal/agent"
	"github.com/rierek/lif/internal/portalloc"
	"github.com/rierek/lif/internal/terminal"
	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/forge"
)

// hubGate is installed for a server that is remote without --allow-remote-agent,
// and in files-only mode whatever the flags say; for no other.
func TestServeHubGateInstalledOnlyWithoutAllowRemoteAgent(t *testing.T) {
	tests := []struct {
		name string
		ip   string
		opts serveOptions
		want bool
	}{
		{"loopback", "127.0.0.1", serveOptions{}, false},
		{"network", "0.0.0.0", serveOptions{}, true},
		{"network, allow agent", "0.0.0.0", serveOptions{allowRemoteAgent: true}, false},
		{"network, allow terminal only", "0.0.0.0", serveOptions{allowRemoteTerminal: true}, true},
		{"loopback, token required", "127.0.0.1", serveOptions{requireToken: true}, true},
		{"loopback, token required, allow agent", "127.0.0.1", serveOptions{requireToken: true, allowRemoteAgent: true}, false},
		{"files-only, loopback", "127.0.0.1", serveOptions{filesOnly: true}, true},
		{"files-only, allow agent", "0.0.0.0", serveOptions{filesOnly: true, allowRemoteAgent: true}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := hubGate(mustAccessOpts(t, tt.ip, tt.opts)) != nil; got != tt.want {
				t.Errorf("gate installed = %v, want %v", got, tt.want)
			}
		})
	}
}

// graphql sends one GraphQL operation as the client with the access token.
func (p *serveProcess) graphql(t *testing.T, query string) string {
	t.Helper()
	body, err := json.Marshal(map[string]string{"query": query})
	if err != nil {
		t.Fatal(err)
	}
	status, resp, _ := p.do(t, "POST", "/api/graphql", p.token, "", string(body))
	if status != http.StatusOK {
		t.Fatalf("%s: status %d, body %s", query, status, resp)
	}
	return resp
}

// worktreeEntries counts what lies in the worktree directory of the project.
func (p *serveProcess) worktreeEntries(t *testing.T) int {
	t.Helper()
	entries, err := filepath.Glob(filepath.Join(p.home, ".lif", "worktrees", "*", "*"))
	if err != nil {
		t.Fatal(err)
	}
	return len(entries)
}

// The hub is served on loopback and with --allow-remote-agent, and refused on a
// remote server without it; item operations work in every case, and the
// terminal follows --allow-remote-terminal alone.
func TestServeRemoteHubRefusal(t *testing.T) {
	tests := []struct {
		name         string
		args         []string
		wantHub      bool
		wantTerminal bool
	}{
		{"loopback", nil, true, true},
		{"remote", []string{"--require-token"}, false, false},
		{"remote, allow agent", []string{"--require-token", "--allow-remote-agent"}, true, false},
		{"remote, allow terminal only", []string{"--require-token", "--allow-remote-terminal"}, false, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := startServeProcess(t, tt.args...)
			before := p.worktreeEntries(t)

			// Subscribe first: the item events below must arrive while it is open.
			events := p.subscribeItems(t)

			resp := p.graphql(t, `mutation { createWorktree(name: "probe") { id path } }`)
			if tt.wantHub {
				if !strings.Contains(resp, `"id":"probe"`) || p.worktreeEntries(t) == before {
					t.Errorf("createWorktree with the hub on: %s (worktree entries %d, before %d)", resp, p.worktreeEntries(t), before)
				}
			} else {
				if !strings.Contains(resp, "--allow-remote-agent") || strings.Contains(resp, `"id":"probe"`) {
					t.Errorf("createWorktree with the hub off: %s, want the error that names --allow-remote-agent", resp)
				}
				if got := p.worktreeEntries(t); got != before {
					t.Errorf("a refused createWorktree left worktree entries: %d, want %d", got, before)
				}
				for _, q := range []string{
					`mutation { openInEditor(workspaceId: "probe") }`,
					`mutation { discardFileChange(filePath: "a", staged: false) }`,
					`mutation { sendAgentMessage(itemId: "x", message: "hi") }`,
				} {
					if resp := p.graphql(t, q); !strings.Contains(resp, "--allow-remote-agent") {
						t.Errorf("%s: %s, want the error that names --allow-remote-agent", q, resp)
					}
				}
				select {
				case msg := <-p.subscribe(t, `subscription { worktreesChanged { id } }`):
					if !strings.Contains(msg, "--allow-remote-agent") {
						t.Errorf("worktreesChanged with the hub off: %s, want the error that names --allow-remote-agent", msg)
					}
				case <-time.After(10 * time.Second):
					t.Errorf("worktreesChanged with the hub off: no answer")
				}
				if resp := p.graphql(t, `{ worktrees { id } fileChanges { path } }`); strings.TrimSpace(resp) != `{"data":{"worktrees":[],"fileChanges":[]}}` {
					t.Errorf("hub queries with the hub off: %s, want empty lists", resp)
				}
			}

			// Item operations work as before.
			resp = p.graphql(t, `mutation { createItem(input: {title: "Plan"}) { id title } }`)
			var created struct {
				Data struct{ CreateItem struct{ ID string } }
			}
			if err := json.Unmarshal([]byte(resp), &created); err != nil || created.Data.CreateItem.ID == "" {
				t.Fatalf("createItem: %s (%v)", resp, err)
			}
			id := created.Data.CreateItem.ID
			if resp := p.graphql(t, `mutation { updateItem(id: "`+id+`", input: {title: "Renamed"}) { title } }`); !strings.Contains(resp, `"title":"Renamed"`) {
				t.Errorf("updateItem: %s", resp)
			}
			if resp := p.graphql(t, `{ items { id title } }`); !strings.Contains(resp, id) {
				t.Errorf("items: %s, want the created item %s", resp, id)
			}
			select {
			case ev := <-events:
				if !strings.Contains(ev, id) {
					t.Errorf("itemChanged event %s, want one for %s", ev, id)
				}
			case <-time.After(10 * time.Second):
				t.Errorf("no itemChanged event after createItem")
			}

			// The attachment route exists only with the hub.
			if status, _, _ := p.do(t, "GET", "/api/attachments/x/y.png", p.token, "", ""); !tt.wantHub && status != http.StatusNotFound {
				t.Errorf("GET /api/attachments/x/y.png with the hub off: status %d, want 404", status)
			}
			// A path under /api/ without a route is no page of the UI, hub on or off.
			if status, _, _ := p.do(t, "GET", "/api/nothing", p.token, "", ""); status != http.StatusNotFound {
				t.Errorf("GET /api/nothing: status %d, want 404", status)
			}

			// The terminal route follows --allow-remote-terminal.
			conn, _, err := p.dialWS(t, "/api/terminal", "http://"+p.host, p.token)
			if conn != nil {
				conn.Close(coderws.StatusNormalClosure, "")
			}
			if (err == nil) != tt.wantTerminal {
				t.Errorf("terminal upgrade error = %v, want served = %v", err, tt.wantTerminal)
			}
		})
	}
}

// The hub has no client in this repository since the web UI of 0.23 left, and
// its API stays: a workspace with its Git state, its run command and the
// pictures of its chat, on a running server.
func TestServeHubWorkspace(t *testing.T) {
	const picture = "PNG"
	p := startServeProcessWith(t, func(project, _ string) {
		if err := os.WriteFile(filepath.Join(project, ".lif.yml"), []byte("agent:\n  enabled: true\nworktree:\n  run: echo up > run.txt\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		dir := filepath.Join(project, ".lif", ".conversations", "attachments", "probe")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "a.png"), []byte(picture), 0o644); err != nil {
			t.Fatal(err)
		}
	})

	var created struct {
		Data struct{ CreateWorktree struct{ Path string } }
	}
	resp := p.graphql(t, `mutation { createWorktree(name: "probe") { path } }`)
	if err := json.Unmarshal([]byte(resp), &created); err != nil || created.Data.CreateWorktree.Path == "" {
		t.Fatalf("createWorktree: %s (%v)", resp, err)
	}
	dir := created.Data.CreateWorktree.Path
	state := func(want string) {
		t.Helper()
		if resp := p.graphql(t, `{ worktrees { id hasChanges hasUnmergedCommits } }`); !strings.Contains(resp, `{"id":"probe",`+want+`}`) {
			t.Errorf("worktrees: %s, want probe with %s", resp, want)
		}
	}
	state(`"hasChanges":false,"hasUnmergedCommits":false`)

	var run struct{ Data struct{ StartRun int } }
	resp = p.graphql(t, `mutation { startRun(workspaceId: "probe") }`)
	if err := json.Unmarshal([]byte(resp), &run); err != nil || run.Data.StartRun == 0 {
		t.Errorf("startRun: %s (%v), want the port of the workspace", resp, err)
	}
	deadline := time.Now().Add(20 * time.Second)
	for {
		if _, err := os.Stat(filepath.Join(dir, "run.txt")); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the run command did not run in the workspace")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if resp := p.graphql(t, `mutation { stopRun(workspaceId: "probe") }`); !strings.Contains(resp, `"stopRun":true`) {
		t.Errorf("stopRun: %s", resp)
	}
	state(`"hasChanges":true,"hasUnmergedCommits":false`)

	for _, args := range [][]string{{"add", "run.txt"}, {"-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "run"}} {
		if out, err := exec.Command("git", append([]string{"-C", dir}, args...)...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	state(`"hasChanges":false,"hasUnmergedCommits":true`)

	for path, want := range map[string]int{
		"/api/attachments/probe/a.png": http.StatusOK,
		"/api/attachments/probe/b.png": http.StatusNotFound,
	} {
		status, body, header := p.do(t, "GET", path, "", "", "")
		if status != want {
			t.Errorf("GET %s: status %d, want %d", path, status, want)
		}
		if status == http.StatusOK && (body != picture || header.Get("X-Content-Type-Options") != "nosniff") {
			t.Errorf("GET %s: body %q, headers %v", path, body, header)
		}
	}
}

// subscribe opens a subscription over graphql-transport-ws and returns the
// channel of its messages: each event, or the error that ends it. It does not
// wait for the server to register the subscription; subscribeItems does.
func (p *serveProcess) subscribe(t *testing.T, query string) <-chan string {
	t.Helper()
	conn, _, err := p.dialWS(t, "/api/graphql", "http://"+p.host, p.token, "graphql-transport-ws")
	if err != nil {
		t.Fatalf("graphql websocket: %v", err)
	}
	t.Cleanup(func() { conn.Close(coderws.StatusNormalClosure, "") })
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)

	var msg struct {
		Type    string          `json:"type"`
		Payload json.RawMessage `json:"payload"`
	}
	if err := wsjson.Write(ctx, conn, map[string]any{"type": "connection_init"}); err != nil {
		t.Fatal(err)
	}
	if err := wsjson.Read(ctx, conn, &msg); err != nil || msg.Type != "connection_ack" {
		t.Fatalf("connection_ack: %v, %+v", err, msg)
	}
	sub := map[string]any{"id": "1", "type": "subscribe", "payload": map[string]string{
		"query": query,
	}}
	if err := wsjson.Write(ctx, conn, sub); err != nil {
		t.Fatal(err)
	}
	out := make(chan string, 16)
	go func() {
		for {
			var m struct {
				Type    string          `json:"type"`
				Payload json.RawMessage `json:"payload"`
			}
			if err := wsjson.Read(ctx, conn, &m); err != nil {
				return
			}
			if m.Type == "next" || m.Type == "error" {
				select {
				case out <- string(m.Payload):
				case <-ctx.Done():
					return
				}
			}
		}
	}()
	return out
}

// subscribeItems subscribes to itemChanged and returns once the server has
// registered the subscription: the initial snapshot is sent after the
// registration, so the events of any later write arrive on the channel.
func (p *serveProcess) subscribeItems(t *testing.T) <-chan string {
	t.Helper()
	events := p.subscribe(t, `subscription { itemChanged(includeInitial: true) { type itemId } }`)
	select {
	case msg := <-events:
		if !strings.Contains(msg, "INITIAL_SNAPSHOT") {
			t.Fatalf("first itemChanged message = %s, want the initial snapshot", msg)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("no initial snapshot after the itemChanged subscription")
	}
	return events
}

// Which managers of the hub reach the GraphQL resolver in each of the five
// modes: a mode that does not serve a part does not hand it out either.
func TestServeResolverGetsOnlyTheServedManagers(t *testing.T) {
	all := &hub{worktrees: &worktree.Manager{}, agents: &agent.Manager{}, terminals: &terminal.Manager{}, ports: &portalloc.Allocator{}, forge: &forge.GitHub{}}
	tests := []struct {
		name          string
		ip            string
		opts          serveOptions
		agent, shared bool // shared: the managers that both the hub and the terminal fields read
	}{
		{"loopback", "127.0.0.1", serveOptions{}, true, true},
		{"remote", "0.0.0.0", serveOptions{}, false, false},
		{"remote, allow terminal only", "0.0.0.0", serveOptions{allowRemoteTerminal: true}, false, true},
		{"remote, allow agent", "0.0.0.0", serveOptions{allowRemoteAgent: true}, true, true},
		{"files-only", "127.0.0.1", serveOptions{filesOnly: true}, false, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := newServeResolver(mustAccessOpts(t, tt.ip, tt.opts), all, "")
			if got := r.AgentMgr != nil; got != tt.agent {
				t.Errorf("agent manager = %v, want %v", got, tt.agent)
			}
			if got := r.Forge != nil; got != tt.agent {
				t.Errorf("forge = %v, want %v", got, tt.agent)
			}
			if got := r.WorktreeMgr != nil; got != tt.shared {
				t.Errorf("worktree manager = %v, want %v", got, tt.shared)
			}
			if got := r.PortAlloc != nil; got != tt.shared {
				t.Errorf("port allocator = %v, want %v", got, tt.shared)
			}
		})
	}
}

// The running server tells no client its schema, and refuses what would cost
// it too much: a long search text, a long list of filters.
func TestServeRefusesIntrospectionAndCostlyRequests(t *testing.T) {
	p := startServeProcess(t)
	for _, q := range []string{`{ __schema { types { name } } }`, `{ __type(name: "Item") { name } }`} {
		if resp := p.graphql(t, q); !strings.Contains(resp, "introspection disabled") {
			t.Errorf("%s: %.200s, want the error that introspection is disabled", q, resp)
		}
	}

	search := func(n int) string { return `{ items(filter: {search: "` + strings.Repeat("a", n) + `"}) { id } }` }
	if resp := p.graphql(t, search(1024)); strings.Contains(resp, "errors") {
		t.Errorf("a search text of 1024 bytes: %.200s", resp)
	}
	if resp := p.graphql(t, search(1025)); !strings.Contains(resp, "the limit is 1024") {
		t.Errorf("a search text of 1025 bytes: %.200s, want an error that names the limit", resp)
	}

	select {
	case msg := <-p.subscribe(t, `subscription { itemCountsChanged(filters: [`+strings.Repeat(`{},`, 201)+`]) }`):
		if !strings.Contains(msg, "exceed the limit of 200") {
			t.Errorf("201 filters: %.200s, want an error that names the limit", msg)
		}
	case <-time.After(10 * time.Second):
		t.Error("201 filters: no answer")
	}
}

// A subscription outside a WebSocket is refused at once: nothing would limit it
// or end it with its device.
func TestServeRefusesASubscriptionWithoutASocket(t *testing.T) {
	p := startServeProcess(t)
	for _, accept := range []string{"application/json", "text/event-stream"} {
		req, err := http.NewRequest("POST", p.url("/api/graphql"), strings.NewReader(`{"query":"subscription { itemChanged { type } }"}`))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", accept)
		if status, body, _ := send(t, req); !strings.Contains(body, "a subscription needs a WebSocket") {
			t.Errorf("Accept %s: status %d, %.200s; want the error that names the WebSocket", accept, status, body)
		}
	}
}

// One WebSocket holds 32 subscriptions. The next one fails, the others go on,
// and an ended one frees its place.
func TestServeLimitsTheSubscriptionsOfOneSocket(t *testing.T) {
	p := startServeProcess(t)
	conn, _, err := p.dialWS(t, "/api/graphql", "http://"+p.host, "", "graphql-transport-ws")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	send := func(v map[string]any) {
		t.Helper()
		if err := wsjson.Write(ctx, conn, v); err != nil {
			t.Fatal(err)
		}
	}
	type message struct {
		ID      string          `json:"id"`
		Type    string          `json:"type"`
		Payload json.RawMessage `json:"payload"`
	}
	// next is the next event of a subscription, whatever its ID.
	next := func() message {
		t.Helper()
		for {
			var m message
			if err := wsjson.Read(ctx, conn, &m); err != nil {
				t.Fatal(err)
			}
			if m.Type == "next" || m.Type == "error" {
				return m
			}
		}
	}
	subscribe := func(id string) {
		send(map[string]any{"id": id, "type": "subscribe", "payload": map[string]any{"query": `subscription { itemIdsChanged }`}})
	}

	send(map[string]any{"type": "connection_init"})
	for i := range maxSubscriptionsPerSocket {
		subscribe(strconv.Itoa(i))
		if m := next(); strings.Contains(string(m.Payload), "errors") {
			t.Fatalf("subscription %d: %s", i, m.Payload)
		}
	}
	subscribe("over")
	if m := next(); m.ID != "over" || !strings.Contains(string(m.Payload), "holds 32 subscriptions") {
		t.Fatalf("one subscription too many: %s %s, want an error that names the limit", m.ID, m.Payload)
	}

	p.graphql(t, `mutation { createItem(input: {title: "Plan"}) { id } }`)
	reached := map[string]bool{}
	for len(reached) < maxSubscriptionsPerSocket {
		reached[next().ID] = true
	}
	if reached["over"] {
		t.Error("the refused subscription got an event")
	}

	send(map[string]any{"id": "0", "type": "complete"})
	time.Sleep(200 * time.Millisecond) // the place is free once the server has ended it
	subscribe("again")
	if m := next(); m.ID != "again" || strings.Contains(string(m.Payload), "errors") {
		t.Errorf("a subscription after another one ended: %s %s", m.ID, m.Payload)
	}
}
