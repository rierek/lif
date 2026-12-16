package commands

import (
	"context"
	"encoding/json"
	"net/http"
	"path/filepath"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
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
