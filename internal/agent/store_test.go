package agent

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNewStore_CreatesDirectory(t *testing.T) {
	dir := t.TempDir()
	itemsDir := filepath.Join(dir, ".beans")
	if err := os.MkdirAll(itemsDir, 0o755); err != nil {
		t.Fatal(err)
	}

	s, err := newStore(itemsDir)
	if err != nil {
		t.Fatalf("newStore: %v", err)
	}

	// Conversations dir should exist
	convDir := filepath.Join(itemsDir, ".conversations")
	if info, err := os.Stat(convDir); err != nil || !info.IsDir() {
		t.Fatalf(".conversations dir not created")
	}

	_ = s // used
}

func TestStoreRoundTrip(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-abc"

	// Initially empty
	msgs, sessionID, err := s.load(itemID)
	if err != nil {
		t.Fatalf("load empty: %v", err)
	}
	if len(msgs) != 0 || sessionID != "" {
		t.Fatalf("expected empty, got %d messages, sessionID=%q", len(msgs), sessionID)
	}

	// Append messages
	if err := s.appendMessage(itemID, Message{Role: RoleUser, Content: "hello"}); err != nil {
		t.Fatalf("append user: %v", err)
	}
	if err := s.appendMessage(itemID, Message{Role: RoleAssistant, Content: "Hi there!"}); err != nil {
		t.Fatalf("append assistant: %v", err)
	}
	if err := s.saveSessionID(itemID, "11111111-1111-4111-8111-111111111111"); err != nil {
		t.Fatalf("save session id: %v", err)
	}

	// Load back
	msgs, sessionID, err = s.load(itemID)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if len(msgs) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(msgs))
	}
	if msgs[0].Role != RoleUser || msgs[0].Content != "hello" {
		t.Errorf("msg[0] = %+v, want user/hello", msgs[0])
	}
	if msgs[1].Role != RoleAssistant || msgs[1].Content != "Hi there!" {
		t.Errorf("msg[1] = %+v, want assistant/Hi there!", msgs[1])
	}
	if sessionID != "11111111-1111-4111-8111-111111111111" {
		t.Errorf("sessionID = %q, want %q", sessionID, "11111111-1111-4111-8111-111111111111")
	}
}

func TestStoreSessionIDUpdates(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-xyz"

	// Save two different session IDs — last one wins on load
	s.saveSessionID(itemID, "33333333-3333-4333-8333-333333333333")
	s.saveSessionID(itemID, "22222222-2222-4222-8222-222222222222")

	_, sessionID, _ := s.load(itemID)
	if sessionID != "22222222-2222-4222-8222-222222222222" {
		t.Errorf("sessionID = %q, want %q", sessionID, "22222222-2222-4222-8222-222222222222")
	}
}

func TestStoreSkipsMalformedLines(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-bad"

	// Write a valid message, then garbage, then another valid message
	p, _ := s.path(itemID)
	f, _ := os.Create(p)
	f.WriteString(`{"type":"message","role":"user","content":"hello"}` + "\n")
	f.WriteString("not json\n")
	f.WriteString(`{"type":"message","role":"assistant","content":"world"}` + "\n")
	f.Close()

	msgs, _, err := s.load(itemID)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if len(msgs) != 2 {
		t.Fatalf("expected 2 messages (skipping bad line), got %d", len(msgs))
	}
}

func TestToolMessagePersistsWithSummary(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-tool"

	// Simulate what readOutput now does: persist tool message with summary included
	s.appendMessage(itemID, Message{Role: RoleUser, Content: "build the project"})
	s.appendMessage(itemID, Message{Role: RoleAssistant, Content: "I'll build it."})
	// Tool message persisted AFTER summary was extracted (deferred persistence)
	s.appendMessage(itemID, Message{Role: RoleTool, Content: "Bash: Build beans binary"})
	s.appendMessage(itemID, Message{Role: RoleTool, Content: "Glob: **/main.go"})
	s.appendMessage(itemID, Message{Role: RoleAssistant, Content: "Done!"})

	// Reload and verify summaries survive
	msgs, _, err := s.load(itemID)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if len(msgs) != 5 {
		t.Fatalf("expected 5 messages, got %d", len(msgs))
	}
	if msgs[2].Content != "Bash: Build beans binary" {
		t.Errorf("tool msg[2] = %q, want %q", msgs[2].Content, "Bash: Build beans binary")
	}
	if msgs[3].Content != "Glob: **/main.go" {
		t.Errorf("tool msg[3] = %q, want %q", msgs[3].Content, "Glob: **/main.go")
	}
}

func TestStoreRejectsPathTraversal(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	malicious := []string{
		"../../../etc/passwd",
		"bean/evil",
		"",
	}
	for _, id := range malicious {
		_, _, err := s.load(id)
		if err == nil {
			t.Errorf("load(%q) should have failed", id)
		}
		if err := s.appendMessage(id, Message{Role: RoleUser, Content: "x"}); err == nil {
			t.Errorf("appendMessage(%q) should have failed", id)
		}
		if err := s.clear(id); err == nil {
			t.Errorf("clear(%q) should have failed", id)
		}
	}
}

// AC3: a malformed item ID is rejected with a text that names the noun as
// item, on every path that validates the ID.
func TestStoreRejectionsNameItem(t *testing.T) {
	s, err := newStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	_, pathErr := s.path("../x")
	_, dirErr := s.attachmentDir("../x")
	_, attErr := s.attachmentPath("../x", "img")
	cleanErr := s.clearAttachments("../x")
	pruneErr := s.pruneAttachments("../x", nil)

	for want, err := range map[string]error{
		"invalid item ID for conversation path":  pathErr,
		"invalid item ID for attachment dir":     dirErr,
		"invalid item ID for attachment:":        attErr,
		"invalid item ID for attachment cleanup": cleanErr,
		"invalid item ID for attachment prune":   pruneErr,
	} {
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("error = %v, want it to contain %q", err, want)
		}
	}
}

func TestStoreImageSaveAndPath(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-img"
	data := []byte("fake-png-data")

	// Save an image
	ref, err := s.saveImage(itemID, "image/png", data)
	if err != nil {
		t.Fatalf("saveImage: %v", err)
	}
	if ref.MediaType != "image/png" {
		t.Errorf("mediaType = %q, want image/png", ref.MediaType)
	}
	if ref.ID == "" {
		t.Fatal("expected non-empty image ID")
	}

	// Verify file exists on disk
	path, err := s.attachmentPath(itemID, ref.ID)
	if err != nil {
		t.Fatalf("attachmentPath: %v", err)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read image file: %v", err)
	}
	if string(got) != string(data) {
		t.Errorf("image data mismatch")
	}
}

func TestStoreImageValidation(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	// Reject unsupported type
	_, err = s.saveImage("bean-1", "image/bmp", []byte("data"))
	if err == nil {
		t.Error("expected error for unsupported image type")
	}

	// Reject oversized image
	big := make([]byte, 6*1024*1024) // 6MB
	_, err = s.saveImage("bean-1", "image/png", big)
	if err == nil {
		t.Error("expected error for oversized image")
	}
}

func TestStoreImageRoundTrip(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-imgrt"
	ref, err := s.saveImage(itemID, "image/jpeg", []byte("jpeg-data"))
	if err != nil {
		t.Fatal(err)
	}

	// Persist a message with images
	msg := Message{
		Role:    RoleUser,
		Content: "look at this",
		Images:  []ImageRef{ref},
	}
	if err := s.appendMessage(itemID, msg); err != nil {
		t.Fatal(err)
	}

	// Load back
	msgs, _, err := s.load(itemID)
	if err != nil {
		t.Fatal(err)
	}
	if len(msgs) != 1 {
		t.Fatalf("expected 1 message, got %d", len(msgs))
	}
	if len(msgs[0].Images) != 1 {
		t.Fatalf("expected 1 image ref, got %d", len(msgs[0].Images))
	}
	if msgs[0].Images[0].ID != ref.ID {
		t.Errorf("image ID = %q, want %q", msgs[0].Images[0].ID, ref.ID)
	}
	if msgs[0].Images[0].MediaType != "image/jpeg" {
		t.Errorf("mediaType = %q, want image/jpeg", msgs[0].Images[0].MediaType)
	}
}

func TestStoreClearRemovesAttachments(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-clr"
	ref, err := s.saveImage(itemID, "image/png", []byte("img"))
	if err != nil {
		t.Fatal(err)
	}

	path, _ := s.attachmentPath(itemID, ref.ID)
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("image file should exist before clear")
	}

	if err := s.clear(itemID); err != nil {
		t.Fatal(err)
	}

	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Error("image file should be deleted after clear")
	}
}

func TestStorePruneAttachments(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	itemID := "bean-prune"
	keep, _ := s.saveImage(itemID, "image/png", []byte("keep"))
	orphan, _ := s.saveImage(itemID, "image/png", []byte("orphan"))

	// Prune, keeping only the first image
	if err := s.pruneAttachments(itemID, []string{keep.ID}); err != nil {
		t.Fatal(err)
	}

	// keep should still exist
	keepPath, _ := s.attachmentPath(itemID, keep.ID)
	if _, err := os.Stat(keepPath); err != nil {
		t.Error("kept image should still exist")
	}

	// orphan should be deleted
	orphanPath, _ := s.attachmentPath(itemID, orphan.ID)
	if _, err := os.Stat(orphanPath); !os.IsNotExist(err) {
		t.Error("orphaned image should be deleted")
	}
}

func TestStoreAttachmentPathTraversal(t *testing.T) {
	dir := t.TempDir()
	s, err := newStore(dir)
	if err != nil {
		t.Fatal(err)
	}

	malicious := []string{"../../../etc/passwd", "foo/bar", "", ".."}
	for _, id := range malicious {
		_, err := s.attachmentPath("bean-1", id)
		if err == nil {
			t.Errorf("attachmentPath(%q) should have failed", id)
		}
	}
}

func TestManagerPersistence(t *testing.T) {
	dir := t.TempDir()

	// Create a manager with persistence
	m := NewManager(dir, nil)
	if m.store == nil {
		t.Fatal("expected store to be initialized")
	}

	// Manually add a session with messages
	m.sessions["bean-1"] = &Session{
		ID:        "bean-1",
		AgentType: "claude",
		Status:    StatusIdle,
		Messages: []Message{
			{Role: RoleUser, Content: "test"},
		},
	}

	// Persist a message through the store
	m.store.appendMessage("bean-1", Message{Role: RoleUser, Content: "test"})
	m.store.appendMessage("bean-1", Message{Role: RoleAssistant, Content: "response"})
	m.store.saveSessionID("bean-1", "44444444-4444-4444-8444-444444444444")

	// Create a new manager (simulating restart) — should load from disk
	m2 := NewManager(dir, nil)
	s := m2.GetSession("bean-1")
	if s == nil {
		t.Fatal("expected session to be loaded from disk")
	}
	if len(s.Messages) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(s.Messages))
	}
	if s.SessionID != "44444444-4444-4444-8444-444444444444" {
		t.Errorf("sessionID = %q, want %q", s.SessionID, "44444444-4444-4444-8444-444444444444")
	}
}

func TestStoreTakesOnlyAnIDForTheSession(t *testing.T) {
	const id = "0b0f8a3e-5c1d-4a52-9d0b-6a4f3c2e1d00"
	for value, want := range map[string]string{id: id, "--version": "", "-c": "", "a title": "", "": ""} {
		s, err := newStore(t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		if err := s.saveSessionID("x-a", value); err != nil {
			t.Fatal(err)
		}
		if _, got, err := s.load("x-a"); err != nil || got != want {
			t.Errorf("%q: session %q, %v, want %q", value, got, err, want)
		}
	}
}

// The folder of the conversations is in the repository, so a pull can bring
// links there.
func TestStoreFollowsNoLinkOut(t *testing.T) {
	outside := t.TempDir()
	secret := filepath.Join(outside, "secret.jsonl")
	const line = `{"type":"message","role":"user","content":"private"}` + "\n"
	if err := os.WriteFile(secret, []byte(line), 0o644); err != nil {
		t.Fatal(err)
	}
	s, err := newStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(s.dir, "attachments"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, target := range map[string]string{"x-a.jsonl": secret, "attachments/x-a": outside} {
		if err := os.Symlink(target, filepath.Join(s.dir, name)); err != nil {
			t.Skipf("no links here: %v", err)
		}
	}

	if messages, _, err := s.load("x-a"); err == nil || len(messages) != 0 {
		t.Errorf("load = %v, %v, want an error", messages, err)
	}
	if err := s.saveSessionID("x-a", "s"); err == nil {
		t.Error("saveSessionID wrote through the link")
	}
	if _, err := s.attachmentPath("x-a", "secret.jsonl"); err == nil {
		t.Error("attachmentPath leads outside")
	}
	if _, err := s.saveImage("x-a", "image/png", []byte("x")); err == nil {
		t.Error("saveImage wrote outside")
	}
	if err := s.pruneAttachments("x-a", nil); err == nil {
		t.Error("pruneAttachments looked outside")
	}
	if got, err := os.ReadFile(secret); err != nil || string(got) != line {
		t.Errorf("the file outside is now %q, %v", got, err)
	}
	if entries, _ := os.ReadDir(outside); len(entries) != 1 {
		t.Errorf("%d files outside, want 1", len(entries))
	}
}

func TestStoreFollowsNoLinkedConversationsFolder(t *testing.T) {
	top := t.TempDir()
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "x-a.jsonl"), []byte(`{"type":"message","role":"user","content":"private"}`+"\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(top, ".conversations")); err != nil {
		t.Skipf("no links here: %v", err)
	}
	s, err := newStore(top)
	if err != nil {
		t.Fatal(err)
	}
	if messages, _, err := s.load("x-a"); err == nil || len(messages) != 0 {
		t.Errorf("load = %v, %v, want an error", messages, err)
	}
}

// A link can also lead from the chats to the items, which are in the store too.
func TestStoreFollowsNoLinkToTheItems(t *testing.T) {
	const text = "---\ntitle: T\n---\n"
	for name, tt := range map[string]struct {
		link, target string
		do           func(s *store) error
	}{
		"clear":  {"attachments", "..", func(s *store) error { return s.clear("archive") }},
		"prune":  {"attachments/x-a", "../..", func(s *store) error { return s.pruneAttachments("x-a", nil) }},
		"append": {"x-a.jsonl", "../x-a--a.md", func(s *store) error { return s.saveSessionID("x-a", "s") }},
		"folder": {"", "archive", func(s *store) error { return s.saveSessionID("x-a", "s") }},
	} {
		root := t.TempDir()
		files := []string{filepath.Join(root, "x-a--a.md"), filepath.Join(root, "archive", "x-b--b.md")}
		if err := os.Mkdir(filepath.Join(root, "archive"), 0o755); err != nil {
			t.Fatal(err)
		}
		for _, file := range files {
			if err := os.WriteFile(file, []byte(text), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		link := filepath.Join(root, ".conversations", tt.link)
		if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(tt.target, link); err != nil {
			t.Skipf("no links here: %v", err)
		}
		s, err := newStore(root)
		if err != nil {
			t.Fatal(err)
		}
		if err := tt.do(s); err == nil {
			t.Errorf("%s: no error", name)
		}
		for _, file := range files {
			if got, err := os.ReadFile(file); err != nil || string(got) != text {
				t.Errorf("%s: %s is now %q, %v", name, filepath.Base(file), got, err)
			}
		}
		if entries, _ := os.ReadDir(filepath.Join(root, "archive")); len(entries) != 1 {
			t.Errorf("%s: the archive holds %d files, want 1", name, len(entries))
		}
	}
}
