package commands

import (
	"context"
	"fmt"
	"testing"

	"github.com/rierek/lif/internal/hooks"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
)

func TestPresentGraphQLErrorCarriesTheCode(t *testing.T) {
	ctx := context.Background()

	blocked := &hooks.BlockedError{Hook: "release-gate", ItemID: "t-1", Message: "missing", Output: "grep: x"}
	got := presentGraphQLError(ctx, fmt.Errorf("wrapped: %w", blocked))
	if got.Extensions["code"] != "POLICY_VIOLATION" || got.Extensions["hook"] != "release-gate" ||
		got.Extensions["itemId"] != "t-1" || got.Extensions["output"] != "grep: x" {
		t.Errorf("gate block: extensions = %v", got.Extensions)
	}

	got = presentGraphQLError(ctx, &itemcore.ETagMismatchError{Provided: "a", Current: "b"})
	if got.Extensions["code"] != "CONFLICT" {
		t.Errorf("etag mismatch: extensions = %v", got.Extensions)
	}

	got = presentGraphQLError(ctx, itemcore.ErrNotFound)
	if got.Extensions != nil {
		t.Errorf("not found: extensions = %v, want none", got.Extensions)
	}
}

func TestPresentGraphQLErrorBatch(t *testing.T) {
	ctx := context.Background()

	refused := &itemgraph.BatchError{Failures: []itemgraph.BatchFailure{
		{ID: "t-1", Err: itemcore.ErrNotFound},
		{ID: "t-2", Err: &itemcore.ETagMismatchError{Provided: "a", Current: "b"}},
	}}
	got := presentGraphQLError(ctx, refused)
	if got.Extensions["code"] != "FILE_ERROR" {
		t.Errorf("code = %v, want the first failure's", got.Extensions["code"])
	}
	failures := got.Extensions["failures"].([]map[string]any)
	if len(failures) != 2 || failures[1]["id"] != "t-2" || failures[1]["code"] != "CONFLICT" {
		t.Errorf("failures = %v", failures)
	}
	if w := got.Extensions["written"].([]map[string]any); len(w) != 0 {
		t.Errorf("written = %v, want none", w)
	}

	taken := presentGraphQLError(ctx, &itemgraph.BatchError{Failures: []itemgraph.BatchFailure{
		{ID: "t-1", Err: itemcore.Invalid("cannot archive t-1: %w", &itemcore.NameTakenError{Path: "archive/t-1--x.md"})},
	}})
	if f := taken.Extensions["failures"].([]map[string]any)[0]; f["takenPath"] != "archive/t-1--x.md" || f["message"] != "cannot archive t-1: archive/t-1--x.md exists already" {
		t.Errorf("name taken: failure = %v", f)
	}

	blocked := &hooks.BlockedError{Hook: "g", ItemID: "t-2", Message: "no"}
	stopped := &itemgraph.BatchError{
		Failures: []itemgraph.BatchFailure{{ID: "t-2", Err: blocked}},
		Written:  []*item.Item{{ID: "t-1"}},
		Skipped:  []string{"t-3"},
	}
	got = presentGraphQLError(ctx, stopped)
	written := got.Extensions["written"].([]map[string]any)
	if got.Extensions["code"] != "POLICY_VIOLATION" || got.Extensions["hook"] != "g" ||
		len(written) != 1 || written[0]["id"] != "t-1" || written[0]["etag"] == "" ||
		got.Extensions["skipped"].([]string)[0] != "t-3" {
		t.Errorf("stopped batch: extensions = %v", got.Extensions)
	}
}
