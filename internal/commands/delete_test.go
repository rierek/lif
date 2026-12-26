package commands

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// setupDeleteTest installs a throwaway core and default config into the
// package globals deleteCmd.RunE reads. delete had no command-level test at
// all before the batch verbs were unified on one JSON shape.
func setupDeleteTest(t *testing.T) {
	t.Helper()
	itemsDir := filepath.Join(t.TempDir(), ".beans")
	if err := os.MkdirAll(itemsDir, 0755); err != nil {
		t.Fatalf("failed to create test .beans dir: %v", err)
	}

	testCfg := config.Default()
	testCore := itemcore.New(itemsDir, testCfg)
	if err := testCore.Load(); err != nil {
		t.Fatalf("failed to load core: %v", err)
	}

	oldCore, oldCfg := core, cfg
	core, cfg = testCore, testCfg
	t.Cleanup(func() { core, cfg = oldCore, oldCfg })
}

func resetDeleteFlags(t *testing.T) {
	t.Helper()
	oldForce, oldJSON := forceDelete, deleteJSON
	forceDelete, deleteJSON = false, false
	t.Cleanup(func() { forceDelete, deleteJSON = oldForce, oldJSON })
}

func mkDeleteItem(t *testing.T, id, title string) *item.Item {
	t.Helper()
	b := &item.Item{
		ID:     id,
		Slug:   item.Slugify(title),
		Title:  title,
		Status: "todo",
		Type:   "task",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("core.Create(%s) error = %v", id, err)
	}
	return b
}

func captureDeleteStdout(t *testing.T, fn func()) []byte {
	t.Helper()
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatalf("os.Pipe() error = %v", err)
	}
	drained := drainPipe(r)
	orig := os.Stdout
	os.Stdout = w
	fn()
	os.Stdout = orig
	if err := w.Close(); err != nil {
		t.Fatalf("closing pipe write end: %v", err)
	}
	data, err := drained()
	if err != nil {
		t.Fatalf("reading captured stdout: %v", err)
	}
	return data
}

// TestDeleteJSONShape pins delete to the same D05 contract as the other
// batch verbs: one ID gives a bare item document, several IDs give a bare
// array instead of the hand-built response delete used to construct.
func TestDeleteJSONShape(t *testing.T) {
	t.Run("single gives a bare bean", func(t *testing.T) {
		setupDeleteTest(t)
		resetDeleteFlags(t)
		b := mkDeleteItem(t, "beans-del1", "First bean")
		deleteJSON = true

		out := captureDeleteStdout(t, func() {
			if err := deleteCmd.RunE(deleteCmd, []string{b.ID}); err != nil {
				t.Fatalf("deleteCmd.RunE() error = %v", err)
			}
		})

		var got struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(out, &got); err != nil {
			t.Fatalf("decoding JSON: %v; output = %s", err, out)
		}
		if got.ID != b.ID {
			t.Errorf("bare bean = %s, want id %s", out, b.ID)
		}
	})

	t.Run("multiple gives a bare array", func(t *testing.T) {
		setupDeleteTest(t)
		resetDeleteFlags(t)
		first := mkDeleteItem(t, "beans-del2", "First bean")
		second := mkDeleteItem(t, "beans-del3", "Second bean")
		deleteJSON = true

		out := captureDeleteStdout(t, func() {
			if err := deleteCmd.RunE(deleteCmd, []string{first.ID, second.ID}); err != nil {
				t.Fatalf("deleteCmd.RunE() error = %v", err)
			}
		})

		var got []struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(out, &got); err != nil {
			t.Fatalf("decoding JSON as a bare array: %v; output = %s", err, out)
		}
		if len(got) != 2 || got[0].ID != first.ID || got[1].ID != second.ID {
			t.Errorf("array = %s, want [%s %s]", out, first.ID, second.ID)
		}
	})
}

// TestDeleteRemovesEveryNamedItem guards the behaviour the shape change sits
// on top of.
func TestDeleteRemovesEveryNamedItem(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	first := mkDeleteItem(t, "beans-del4", "First bean")
	second := mkDeleteItem(t, "beans-del5", "Second bean")
	forceDelete = true

	captureDeleteStdout(t, func() {
		if err := deleteCmd.RunE(deleteCmd, []string{first.ID, second.ID}); err != nil {
			t.Fatalf("deleteCmd.RunE() error = %v", err)
		}
	})

	for _, id := range []string{first.ID, second.ID} {
		if _, err := core.Get(id); err == nil {
			t.Errorf("bean %s still resolves after delete", id)
		}
	}
}

// answerDeletePrompt runs fn with os.Stdin replaced by answer and returns
// what the prompt wrote.
func answerDeletePrompt(t *testing.T, answer string, fn func()) string {
	t.Helper()
	in, err := os.CreateTemp(t.TempDir(), "stdin")
	if err != nil {
		t.Fatal(err)
	}
	// Windows cannot delete an open file, and the temp dir goes after this.
	t.Cleanup(func() { in.Close() })
	if _, err := in.WriteString(answer); err != nil {
		t.Fatal(err)
	}
	if _, err := in.Seek(0, io.SeekStart); err != nil {
		t.Fatal(err)
	}
	old := os.Stdin
	os.Stdin = in
	t.Cleanup(func() { os.Stdin = old })
	return string(captureDeleteStdout(t, fn))
}

// Delete takes the attachment directory with the item, so the prompt has to
// say which files that is before the operator consents. Under the current
// sink those are the container's design documents, and a confirmation that
// names only the item understates what it destroys -- the same reason
// rename's --dry-run names the attachment move.
func TestDeletePromptNamesAttachments(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	b := mkDeleteItem(t, "beans-del6", "Host bean")
	dir := filepath.Join(core.Root(), itemcore.AttachmentsDir, b.ID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "DESIGN.md"), []byte("x\n"), 0644); err != nil {
		t.Fatal(err)
	}

	out := answerDeletePrompt(t, "n\n", func() {
		if confirmDeleteMultiple([]itemWithLinks{{item: b, attachments: []string{"DESIGN.md"}}}) {
			t.Fatal("prompt accepted a declined deletion")
		}
	})

	if !strings.Contains(out, "DESIGN.md") {
		t.Fatalf("prompt does not name the attachment:\n%s", out)
	}
}

// The command has to collect the names itself; a prompt that is only fed by
// its caller's test would pass while the real run says nothing.
func TestDeleteRunNamesAttachments(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	b := mkDeleteItem(t, "beans-del7", "Host bean")
	dir := filepath.Join(core.Root(), itemcore.AttachmentsDir, b.ID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "REQUIREMENTS.md"), []byte("x\n"), 0644); err != nil {
		t.Fatal(err)
	}

	out := answerDeletePrompt(t, "n\n", func() {
		if err := deleteCmd.RunE(deleteCmd, []string{b.ID}); err != nil {
			t.Fatalf("deleteCmd.RunE() error = %v", err)
		}
	})

	if !strings.Contains(out, "REQUIREMENTS.md") {
		t.Fatalf("delete run does not name the attachment:\n%s", out)
	}
	if _, err := core.Get(b.ID); err != nil {
		t.Fatalf("declined deletion still removed the bean: %v", err)
	}
}

// AC3: delete's lookup error and both confirmation prompts name the noun as
// item.
func TestDeleteTextsNameItems(t *testing.T) {
	t.Run("unknown id", func(t *testing.T) {
		setupDeleteTest(t)
		resetDeleteFlags(t)
		err := deleteCmd.RunE(deleteCmd, []string{"beans-nope"})
		if err == nil || err.Error() != "item not found: beans-nope" {
			t.Errorf("error = %v, want %q", err, "item not found: beans-nope")
		}
	})

	linked := func(t *testing.T) (*item.Item, []itemWithLinks) {
		t.Helper()
		setupDeleteTest(t)
		resetDeleteFlags(t)
		parent := mkDeleteItem(t, "beans-delp", "Parent")
		child := &item.Item{ID: "beans-delc", Slug: "child", Title: "Child", Status: "todo", Type: "task", Parent: parent.ID}
		if err := core.Create(child); err != nil {
			t.Fatal(err)
		}
		return parent, []itemWithLinks{{item: parent, links: core.FindIncomingLinks(parent.ID)}}
	}

	t.Run("single prompt warns about linking items", func(t *testing.T) {
		_, targets := linked(t)
		out := answerDeletePrompt(t, "n\n", func() { confirmDeleteMultiple(targets) })
		if want := "Warning: 1 item(s) link to 'Parent':"; !strings.Contains(out, want) {
			t.Errorf("prompt = %q, want it to contain %q", out, want)
		}
	})

	t.Run("batch prompt", func(t *testing.T) {
		_, targets := linked(t)
		other := mkDeleteItem(t, "beans-delo", "Other")
		targets = append(targets, itemWithLinks{item: other})
		out := answerDeletePrompt(t, "n\n", func() { confirmDeleteMultiple(targets) })
		for _, want := range []string{
			"About to move 2 item(s) to the trash:",
			"Warning: 1 item(s) have incoming references (1 total) that will be removed.",
		} {
			if !strings.Contains(out, want) {
				t.Errorf("prompt = %q, want it to contain %q", out, want)
			}
		}
	})
}

func TestDeleteMovesToTrashAndSaysHowToRestore(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	b := mkDeleteItem(t, "beans-delt", "Trashed")
	forceDelete = true

	out := captureDeleteStdout(t, func() {
		if err := deleteCmd.RunE(deleteCmd, []string{b.ID}); err != nil {
			t.Fatalf("delete: %v", err)
		}
	})
	want := "Moved beans-delt to the trash; restore it with lif trash restore beans-delt\n"
	if string(out) != want {
		t.Errorf("output = %q, want %q", out, want)
	}
	if got := trashedOf(t, core); len(got) != 1 || got[0].ID != b.ID {
		t.Errorf("TrashList() = %v, want the deleted item", got)
	}
}

// The item changes while the prompt is open: the delete sends the etag it
// read before the prompt, fails with the conflict message and deletes nothing.
func TestDeleteFailsWhenItemChangedDuringPrompt(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	b := mkDeleteItem(t, "beans-delc2", "Changing")
	path := filepath.Join(core.Root(), b.Path)

	inR, inW, _ := os.Pipe()
	outR, outW, _ := os.Pipe()
	origIn, origOut := os.Stdin, os.Stdout
	os.Stdin, os.Stdout = inR, outW
	t.Cleanup(func() { os.Stdin, os.Stdout = origIn, origOut })

	done := make(chan error, 1)
	go func() { done <- deleteCmd.RunE(deleteCmd, []string{b.ID}) }()

	// Wait for the prompt, then change the file, then answer.
	rd := bufio.NewReader(outR)
	for {
		line, err := rd.ReadString(' ')
		if err != nil {
			t.Fatalf("reading prompt: %v", err)
		}
		if strings.HasSuffix(line, "[y/N] ") || line == "[y/N]" {
			break
		}
	}
	data, _ := os.ReadFile(path)
	if err := os.WriteFile(path, append(data, "\nedited by someone else\n"...), 0644); err != nil {
		t.Fatal(err)
	}
	io.WriteString(inW, "y\n")

	err := <-done
	os.Stdin, os.Stdout = origIn, origOut
	var mismatch *itemcore.ETagMismatchError
	if !errors.As(err, &mismatch) && (err == nil || !strings.Contains(err.Error(), "etag mismatch")) {
		t.Fatalf("delete error = %v, want the etag conflict", err)
	}
	if _, statErr := os.Stat(path); statErr != nil {
		t.Errorf("item file gone after a refused delete: %v", statErr)
	}
	if got := trashedOf(t, core); len(got) != 0 {
		t.Errorf("trash = %v, want empty", got)
	}
}

func resetTrashFlags(t *testing.T) {
	t.Helper()
	oldJSON, oldForce, oldOlder := trashListJSON, trashEmptyForce, trashEmptyOlderStr
	trashListJSON, trashEmptyForce, trashEmptyOlderStr = false, false, ""
	t.Cleanup(func() { trashListJSON, trashEmptyForce, trashEmptyOlderStr = oldJSON, oldForce, oldOlder })
}

func TestTrashListRestoreEmpty(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	resetTrashFlags(t)
	a := mkDeleteItem(t, "beans-tra1", "First trashed")
	other := mkDeleteItem(t, "beans-tra2", "Second trashed")
	forceDelete = true
	captureDeleteStdout(t, func() {
		if err := deleteCmd.RunE(deleteCmd, []string{a.ID, other.ID}); err != nil {
			t.Fatal(err)
		}
	})

	t.Run("list --json", func(t *testing.T) {
		trashListJSON = true
		defer func() { trashListJSON = false }()
		out := captureDeleteStdout(t, func() {
			if err := trashListCmd.RunE(trashListCmd, nil); err != nil {
				t.Fatal(err)
			}
		})
		var got []itemcore.TrashEntry
		if err := json.Unmarshal(out, &got); err != nil {
			t.Fatalf("list --json is not a TrashEntry array: %v\n%s", err, out)
		}
		if len(got) != 2 || got[0].Title == "" {
			t.Errorf("list --json = %+v", got)
		}
	})

	t.Run("list text", func(t *testing.T) {
		out := string(captureDeleteStdout(t, func() { _ = trashListCmd.RunE(trashListCmd, nil) }))
		for _, want := range []string{"beans-tra1", "First trashed", "beans-tra2"} {
			if !strings.Contains(out, want) {
				t.Errorf("list = %q, want %q", out, want)
			}
		}
	})

	t.Run("restore", func(t *testing.T) {
		out := string(captureDeleteStdout(t, func() {
			if err := trashRestoreCmd.RunE(trashRestoreCmd, []string{"beans-tra1"}); err != nil {
				t.Fatal(err)
			}
		}))
		if !strings.Contains(out, "Restored beans-tra1") {
			t.Errorf("restore output = %q", out)
		}
		if _, err := core.Get("beans-tra1"); err != nil {
			t.Errorf("item not back: %v", err)
		}
		if err := trashRestoreCmd.RunE(trashRestoreCmd, []string{"beans-nope"}); err == nil {
			t.Error("restore of an unknown ID succeeded")
		}
	})

	t.Run("empty -f", func(t *testing.T) {
		trashEmptyForce = true
		out := string(captureDeleteStdout(t, func() {
			if err := trashEmptyCmd.RunE(trashEmptyCmd, nil); err != nil {
				t.Fatal(err)
			}
		}))
		if !strings.Contains(out, "Removed 1 item(s)") || len(trashedOf(t, core)) != 0 {
			t.Errorf("empty output = %q, trash = %v", out, trashedOf(t, core))
		}
	})
}

func TestTrashEmptyConfirmsAndHonoursOlderThan(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	resetTrashFlags(t)
	b := mkDeleteItem(t, "beans-tre1", "Recent")
	forceDelete = true
	captureDeleteStdout(t, func() { _ = deleteCmd.RunE(deleteCmd, []string{b.ID}) })

	// --older-than 1h leaves an item deleted a moment ago alone.
	trashEmptyOlderStr = "1h"
	trashEmptyForce = true
	out := string(captureDeleteStdout(t, func() { _ = trashEmptyCmd.RunE(trashEmptyCmd, nil) }))
	if !strings.Contains(out, "Nothing to remove") || len(trashedOf(t, core)) != 1 {
		t.Errorf("--older-than 1h removed a recent item: %q", out)
	}

	// Without -f an answer other than y cancels.
	trashEmptyOlderStr, trashEmptyForce = "", false
	out = string(answerDeletePrompt(t, "n\n", func() { _ = trashEmptyCmd.RunE(trashEmptyCmd, nil) }))
	if !strings.Contains(out, "Permanently remove 1 item(s) from the trash? [y/N]") || len(trashedOf(t, core)) != 1 {
		t.Errorf("empty without -f: output %q, trash %v", out, trashedOf(t, core))
	}
}

func TestTrashEmptyOneID(t *testing.T) {
	setupDeleteTest(t)
	resetDeleteFlags(t)
	resetTrashFlags(t)
	keep := mkDeleteItem(t, "beans-tro1", "Keep in the trash")
	drop := mkDeleteItem(t, "beans-tro2", "Drop for good")
	forceDelete = true
	captureDeleteStdout(t, func() {
		_ = deleteCmd.RunE(deleteCmd, []string{keep.ID})
		_ = deleteCmd.RunE(deleteCmd, []string{drop.ID})
	})

	trashEmptyForce = true
	out := string(captureDeleteStdout(t, func() {
		if err := trashEmptyCmd.RunE(trashEmptyCmd, []string{drop.ID}); err != nil {
			t.Fatal(err)
		}
	}))
	if !strings.Contains(out, "Removed "+drop.ID) {
		t.Errorf("output = %q", out)
	}
	if got := trashedOf(t, core); len(got) != 1 || got[0].ID != keep.ID {
		t.Errorf("trash = %v, want only %s", got, keep.ID)
	}
	if err := trashEmptyCmd.RunE(trashEmptyCmd, []string{"beans-nope"}); err == nil {
		t.Error("removing an unknown ID succeeded")
	}
	trashEmptyOlderStr = "1h"
	if err := trashEmptyCmd.RunE(trashEmptyCmd, []string{keep.ID}); err == nil {
		t.Error("--older-than with an ID was accepted")
	}
}

func TestParseAge(t *testing.T) {
	for in, want := range map[string]time.Duration{"720h": 720 * time.Hour, "30d": 30 * 24 * time.Hour, "90m": 90 * time.Minute} {
		if got, err := parseAge(in); err != nil || got != want {
			t.Errorf("parseAge(%q) = %v, %v; want %v", in, got, err, want)
		}
	}
	for _, in := range []string{"", "soon", "-1h", "xd", "-2d"} {
		if _, err := parseAge(in); err == nil {
			t.Errorf("parseAge(%q) succeeded", in)
		}
	}
}

// trashedOf lists the trash and fails the test on an error.
func trashedOf(t *testing.T, c *itemcore.Core) []itemcore.TrashEntry {
	t.Helper()
	got, err := c.Trashed()
	if err != nil {
		t.Fatalf("Trashed: %v", err)
	}
	return got
}

// The links and attachments of an ID that a second file carries stay, so the
// question does not announce that they go, and the delete does not say they went.
func TestDeleteOfADuplicateIDAnnouncesNoLinkRemoval(t *testing.T) {
	store := filepath.Join(t.TempDir(), ".lif")
	for name, content := range map[string]string{
		"beans-dup--a.md":            "---\ntitle: A\nstatus: todo\n---\n",
		"beans-dup--b.md":            "---\ntitle: B\nstatus: todo\n---\n",
		"beans-lnk--c.md":            "---\ntitle: C\nstatus: todo\nblocked_by: [beans-dup]\n---\n",
		"attachments/beans-dup/n.md": "note",
	} {
		path := filepath.Join(store, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	out := answerDeletePrompt(t, "y\n", func() {
		if _, stderr, err := runRootWithArgs(t, "--lif-path", store, "delete", "beans-dup"); err != nil {
			t.Errorf("delete: %v, %s", err, stderr)
		}
	})
	for _, wrong := range []string{"link to", "references", "reference(s)", "Attachments that move"} {
		if strings.Contains(out, wrong) {
			t.Errorf("output = %q, want no %q", out, wrong)
		}
	}
	if !strings.Contains(out, "Move 'B' (beans-dup--b.md) to the trash?") {
		t.Errorf("output = %q, want the question", out)
	}
	if content, err := os.ReadFile(filepath.Join(store, "beans-lnk--c.md")); err != nil || !strings.Contains(string(content), "beans-dup") {
		t.Errorf("linking file = %q, %v, want its link", content, err)
	}
}
