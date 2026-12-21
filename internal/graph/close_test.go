package graph

import (
	"context"
	"errors"
	"os/exec"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/itemcore"
)

func gitRepoWithCommit(t *testing.T) (dir, sha string) {
	t.Helper()
	dir = t.TempDir()
	for _, args := range [][]string{
		{"init", "-b", "main"},
		{"config", "user.email", "t@t.com"},
		{"config", "user.name", "T"},
		{"commit", "--allow-empty", "-m", "init"},
	} {
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	cmd := exec.Command("git", "rev-parse", "HEAD")
	cmd.Dir = dir
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	return dir, strings.TrimSpace(string(out))
}

func TestMutationCompleteItem(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()

	t.Run("summary and commit", func(t *testing.T) {
		dir, want := gitRepoWithCommit(t)
		resolver.ProjectRoot = dir
		createTestItem(t, core, "c-1", "One", "todo")
		summary, ref := "All done.", "HEAD"
		got, err := mr.CompleteItem(ctx, "c-1", &summary, &ref, nil)
		if err != nil {
			t.Fatal(err)
		}
		if got.Status != "completed" || !strings.Contains(got.Body, "## Summary of Changes\n\nAll done.") {
			t.Errorf("status %q body %q", got.Status, got.Body)
		}
		if got.Extra["commit"] != want {
			t.Errorf("commit field = %v, want full sha %s", got.Extra["commit"], want)
		}
	})

	t.Run("unresolvable commit writes nothing", func(t *testing.T) {
		createTestItem(t, core, "c-2", "Two", "todo")
		ref := "no-such-ref"
		_, err := mr.CompleteItem(ctx, "c-2", nil, &ref, nil)
		var ve *itemcore.ValidationError
		if !errors.As(err, &ve) || !strings.Contains(err.Error(), "does not resolve to a commit") {
			t.Fatalf("err = %v, want validation error from ResolveCommit", err)
		}
		if b, _ := core.Get("c-2"); b.Status != "todo" {
			t.Errorf("status = %q, want todo", b.Status)
		}
	})

	t.Run("stale ifMatch writes nothing", func(t *testing.T) {
		b := createTestItem(t, core, "c-3", "Three", "todo")
		stale := "stale"
		_, err := mr.CompleteItem(ctx, "c-3", nil, nil, &stale)
		var mismatch *itemcore.ETagMismatchError
		if !errors.As(err, &mismatch) {
			t.Fatalf("err = %T %v, want ETagMismatchError", err, err)
		}
		if got, _ := core.Get("c-3"); got.Status != "todo" {
			t.Errorf("status = %q, want todo", got.Status)
		}
		etag := b.ETag()
		if _, err := mr.CompleteItem(ctx, "c-3", nil, nil, &etag); err != nil {
			t.Errorf("fresh etag: %v", err)
		}
	})

	t.Run("status policy blocks the write", func(t *testing.T) {
		core.Config().Items.RequireFieldsOn = map[string][]string{"completed": {"commit"}}
		t.Cleanup(func() { core.Config().Items.RequireFieldsOn = nil })
		createTestItem(t, core, "c-4", "Four", "todo")
		_, err := mr.CompleteItem(ctx, "c-4", nil, nil, nil)
		var pv *itemcore.PolicyViolationError
		if !errors.As(err, &pv) {
			t.Fatalf("err = %T %v, want PolicyViolationError", err, err)
		}
		if got, _ := core.Get("c-4"); got.Status != "todo" {
			t.Errorf("status = %q, want todo", got.Status)
		}
	})
}

func TestMutationScrapItem(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()

	t.Run("reason is appended", func(t *testing.T) {
		createTestItem(t, core, "s-1", "One", "todo")
		got, err := mr.ScrapItem(ctx, "s-1", "No longer needed.", nil)
		if err != nil {
			t.Fatal(err)
		}
		if got.Status != "scrapped" || !strings.Contains(got.Body, "## Reason for Scrapping\n\nNo longer needed.") {
			t.Errorf("status %q body %q", got.Status, got.Body)
		}
	})

	t.Run("blank reason is refused", func(t *testing.T) {
		createTestItem(t, core, "s-2", "Two", "todo")
		_, err := mr.ScrapItem(ctx, "s-2", "  ", nil)
		if err == nil || !strings.Contains(err.Error(), "reason is required") {
			t.Fatalf("err = %v", err)
		}
		if got, _ := core.Get("s-2"); got.Status != "todo" {
			t.Errorf("status = %q, want todo", got.Status)
		}
	})

	t.Run("stale ifMatch writes nothing", func(t *testing.T) {
		createTestItem(t, core, "s-3", "Three", "todo")
		stale := "stale"
		_, err := mr.ScrapItem(ctx, "s-3", "x", &stale)
		var mismatch *itemcore.ETagMismatchError
		if !errors.As(err, &mismatch) {
			t.Fatalf("err = %T %v", err, err)
		}
	})
}
