package graph

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	coderws "github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestArchiveFilter(t *testing.T) {
	live := &item.Item{ID: "live", Path: "live--a.md"}
	arch := &item.Item{ID: "arch", Path: "archive/arch--a.md"}
	moved := &item.Item{ID: "live", Path: "archive/live--a.md"}

	t.Run("without includeArchived", func(t *testing.T) {
		f := newArchiveFilter(false, false)
		if got := f.snapshot([]*item.Item{live, arch}); len(got) != 1 || got[0].ID != "live" {
			t.Fatalf("snapshot = %v, want only the live item", got)
		}

		// An archived item the subscriber never saw stays out of every event.
		for _, ev := range []itemcore.ItemEvent{
			{Type: itemcore.EventCreated, Item: arch, ItemID: "arch"},
			{Type: itemcore.EventUpdated, Item: arch, ItemID: "arch"},
			{Type: itemcore.EventDeleted, ItemID: "arch"},
		} {
			if got, ok := f.event(ev); ok {
				t.Errorf("%v event of an archived item passed: %+v", ev.Type, got)
			}
		}

		// A held item keeps its UPDATED.
		if got, ok := f.event(itemcore.ItemEvent{Type: itemcore.EventUpdated, Item: live, ItemID: "live"}); !ok || got.Type != model.ChangeTypeUpdated {
			t.Errorf("update of a held item = %+v, %v; want UPDATED", got, ok)
		}

		// A held item that moves into the archive disappears from the client.
		got, ok := f.event(itemcore.ItemEvent{Type: itemcore.EventUpdated, Item: moved, ItemID: "live"})
		if !ok || got.Type != model.ChangeTypeDeleted || got.ItemID != "live" || got.Item != nil {
			t.Fatalf("archiving a held item = %+v, %v; want DELETED live", got, ok)
		}
		// Nothing is held any more, so its later events stay out.
		if _, ok := f.event(itemcore.ItemEvent{Type: itemcore.EventDeleted, ItemID: "live"}); ok {
			t.Error("DELETED of an item the client no longer holds passed")
		}

		// Unarchived again: it arrives like a new item.
		got, ok = f.event(itemcore.ItemEvent{Type: itemcore.EventUpdated, Item: live, ItemID: "live"})
		if !ok || got.Type != model.ChangeTypeCreated || got.Item != live {
			t.Fatalf("unarchive = %+v, %v; want CREATED with the item", got, ok)
		}
		if got, ok := f.event(itemcore.ItemEvent{Type: itemcore.EventDeleted, ItemID: "live"}); !ok || got.Type != model.ChangeTypeDeleted {
			t.Errorf("DELETED of a held item = %+v, %v", got, ok)
		}
	})

	t.Run("with onlyArchived", func(t *testing.T) {
		f := newArchiveFilter(true, true) // includeArchived is ignored
		if got := f.snapshot([]*item.Item{live, arch}); len(got) != 1 || got[0].ID != "arch" {
			t.Fatalf("snapshot = %v, want only the archived item", got)
		}
		for _, ev := range []itemcore.ItemEvent{
			{Type: itemcore.EventUpdated, Item: live, ItemID: "live"},
			{Type: itemcore.EventDeleted, ItemID: "live"},
		} {
			if got, ok := f.event(ev); ok {
				t.Errorf("%v event of a live item passed: %+v", ev.Type, got)
			}
		}

		// An item moved into the archive is new to the subscriber.
		got, ok := f.event(itemcore.ItemEvent{Type: itemcore.EventUpdated, Item: moved, ItemID: "live"})
		if !ok || got.Type != model.ChangeTypeCreated || got.Item != moved {
			t.Fatalf("archive = %+v, %v; want CREATED with the item", got, ok)
		}
		// Moved out again, it disappears.
		got, ok = f.event(itemcore.ItemEvent{Type: itemcore.EventUpdated, Item: live, ItemID: "live"})
		if !ok || got.Type != model.ChangeTypeDeleted || got.ItemID != "live" || got.Item != nil {
			t.Fatalf("unarchive = %+v, %v; want DELETED live", got, ok)
		}
	})

	t.Run("with includeArchived", func(t *testing.T) {
		f := newArchiveFilter(true, false)
		if got := f.snapshot([]*item.Item{live, arch}); len(got) != 2 {
			t.Fatalf("snapshot has %d items, want 2", len(got))
		}
		for _, ev := range []itemcore.ItemEvent{
			{Type: itemcore.EventCreated, Item: arch, ItemID: "arch"},
			{Type: itemcore.EventUpdated, Item: moved, ItemID: "live"},
			{Type: itemcore.EventDeleted, ItemID: "arch"},
		} {
			if got, ok := f.event(ev); !ok || got.ItemID != ev.ItemID {
				t.Errorf("%v event of %s = %+v, %v; want it passed unchanged", ev.Type, ev.ItemID, got, ok)
			}
		}
	})
}

func TestItemChangedArchive(t *testing.T) {
	resolver, core := setupTestResolver(t)
	createTestItem(t, core, "keep", "Keep", "todo")
	createTestItem(t, core, "gone", "Gone", "completed")
	createTestItem(t, core, "old", "Old", "completed")
	if err := core.Archive("old", nil); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	sr := resolver.Subscription()
	plain, err := sr.ItemChanged(ctx, new(true), nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	full, err := sr.ItemChanged(ctx, new(true), new(true), nil)
	if err != nil {
		t.Fatal(err)
	}
	only, err := sr.ItemChanged(ctx, new(true), nil, new(true))
	if err != nil {
		t.Fatal(err)
	}

	ids := func(ev *model.ItemChangeEvent) string {
		var s []string
		for _, b := range ev.Items {
			s = append(s, b.ID)
		}
		slices.Sort(s)
		return strings.Join(s, ",")
	}
	if ev, _ := recvWithin(t, plain, 5*time.Second, "plain snapshot"); ids(ev) != "gone,keep" {
		t.Errorf("snapshot without includeArchived = %q, want gone,keep", ids(ev))
	}
	if ev, _ := recvWithin(t, full, 5*time.Second, "full snapshot"); ids(ev) != "gone,keep,old" {
		t.Errorf("snapshot with includeArchived = %q, want gone,keep,old", ids(ev))
	}
	if ev, _ := recvWithin(t, only, 5*time.Second, "archive snapshot"); ids(ev) != "old" {
		t.Errorf("snapshot with onlyArchived = %q, want old", ids(ev))
	}

	if err := core.Archive("gone", nil); err != nil {
		t.Fatal(err)
	}

	ev, _ := recvWithin(t, plain, 5*time.Second, "DELETED for the archived item")
	if ev.Type != model.ChangeTypeDeleted || ev.ItemID != "gone" {
		t.Errorf("plain subscriber got %v %s, want DELETED gone", ev.Type, ev.ItemID)
	}
	ev, _ = recvWithin(t, full, 5*time.Second, "UPDATED for the archived item")
	if ev.Type != model.ChangeTypeUpdated || ev.ItemID != "gone" {
		t.Errorf("full subscriber got %v %s, want UPDATED gone", ev.Type, ev.ItemID)
	}
	ev, _ = recvWithin(t, only, 5*time.Second, "CREATED for the archived item")
	if ev.Type != model.ChangeTypeCreated || ev.ItemID != "gone" {
		t.Fatalf("archive subscriber got %v %s, want CREATED gone", ev.Type, ev.ItemID)
	}
	if archived, err := resolver.Item().Archived(ctx, ev.Item); err != nil || !archived {
		t.Errorf("Item.archived = %v, %v; want true", archived, err)
	}

	if err := core.Unarchive("gone", nil); err != nil {
		t.Fatal(err)
	}
	ev, _ = recvWithin(t, only, 5*time.Second, "DELETED for the unarchived item")
	if ev.Type != model.ChangeTypeDeleted || ev.ItemID != "gone" {
		t.Errorf("archive subscriber got %v %s, want DELETED gone", ev.Type, ev.ItemID)
	}
}

// rowFields is the selection of one list row.
const rowFields = `id title status type priority tags parentId blockedByIds blockingIds order createdAt updatedAt etag`

// snapshotFrame runs the itemChanged subscription over a real WebSocket and
// returns the raw text of the INITIAL_SNAPSHOT frame.
func snapshotFrame(t *testing.T, resolver *Resolver, selection string) string {
	t.Helper()
	gql := handler.New(NewExecutableSchema(Config{Resolvers: resolver}))
	gql.AddTransport(transport.Websocket{})
	srv := httptest.NewServer(gql)
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	c, _, err := coderws.Dial(ctx, "ws"+srv.URL[len("http"):], &coderws.DialOptions{Subprotocols: []string{"graphql-transport-ws"}})
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close(coderws.StatusNormalClosure, "")
	c.SetReadLimit(-1)

	if err := wsjson.Write(ctx, c, map[string]any{"type": "connection_init"}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Read(ctx); err != nil { // connection_ack
		t.Fatal(err)
	}
	query := `subscription { itemChanged(includeInitial: true) { type itemId items { ` + selection + ` } } }`
	if err := wsjson.Write(ctx, c, map[string]any{"id": "1", "type": "subscribe", "payload": map[string]any{"query": query}}); err != nil {
		t.Fatal(err)
	}
	_, data, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// writeItems fills a store with n items on disk, before the core loads it.
func writeItems(t *testing.T, n int) *Resolver {
	t.Helper()
	itemsDir := filepath.Join(t.TempDir(), ".beans")
	if err := os.MkdirAll(itemsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for i := range n {
		id := fmt.Sprintf("t-%05d", i)
		parent := ""
		if i%10 != 0 {
			parent = fmt.Sprintf("parent: t-%05d\n", i-i%10)
		}
		blocking := ""
		if i%7 == 0 && i > 0 {
			blocking = fmt.Sprintf("blocking:\n  - t-%05d\n", i-1)
		}
		doc := fmt.Sprintf("---\n# %s\ntitle: Item number %d with a title of ordinary length\nstatus: todo\ntype: task\npriority: normal\ntags:\n  - web-ui\n  - slice-1\ncreated_at: 2026-12-15T21:52:15Z\nupdated_at: 2026-12-17T08:57:14Z\norder: a%d\nmyextra: EXTRAKEY-%d\n%s%s---\n\nBODYTEXT-%d %s\n",
			id, i, i, i, parent, blocking, i, strings.Repeat("lorem ipsum ", 100))
		if err := os.WriteFile(filepath.Join(itemsDir, id+"--item.md"), []byte(doc), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	core := itemcore.New(itemsDir, config.Default())
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	return &Resolver{CoreResolver: &itemgraph.CoreResolver{Core: core}}
}

func TestItemChangedRowFieldsFrame(t *testing.T) {
	t.Run("a row selection carries no body and no extra key", func(t *testing.T) {
		frame := snapshotFrame(t, writeItems(t, 30), rowFields)
		for _, leak := range []string{"BODYTEXT", "lorem ipsum", "EXTRAKEY", "myextra", `"extra"`, `"body"`} {
			if strings.Contains(frame, leak) {
				t.Fatalf("frame contains %q: %.300s", leak, frame)
			}
		}
		var msg struct {
			Type    string
			Payload struct {
				Data struct {
					ItemChanged struct {
						Type  string
						Items []map[string]any
					}
				}
			}
		}
		if err := json.Unmarshal([]byte(frame), &msg); err != nil {
			t.Fatal(err)
		}
		ic := msg.Payload.Data.ItemChanged
		if ic.Type != "INITIAL_SNAPSHOT" || len(ic.Items) != 30 {
			t.Fatalf("frame = %s %d items, want INITIAL_SNAPSHOT with 30", ic.Type, len(ic.Items))
		}
	})

	t.Run("a selection of the body does carry it", func(t *testing.T) {
		// Guards the check above: the same frame with body selected has the text.
		if frame := snapshotFrame(t, writeItems(t, 3), "id body"); !strings.Contains(frame, "BODYTEXT") {
			t.Error("test store has no body text; the leak check above proves nothing")
		}
	})

	t.Run("6000 items stay under 2 MB", func(t *testing.T) {
		frame := snapshotFrame(t, writeItems(t, 6000), rowFields)
		t.Logf("INITIAL_SNAPSHOT frame of 6000 items: %d bytes", len(frame))
		if len(frame) > 2<<20 {
			t.Errorf("frame is %d bytes, want at most %d", len(frame), 2<<20)
		}
	})
}
