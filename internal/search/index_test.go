package search

import (
	"reflect"
	"sort"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

func mustNewID(t *testing.T) string {
	t.Helper()
	id, err := item.NewID("", 4)
	if err != nil {
		t.Fatalf("NewID error: %v", err)
	}
	return id
}

func setupTestIndex(t *testing.T) *Index {
	t.Helper()
	idx, err := NewIndex()
	if err != nil {
		t.Fatalf("NewIndex() error = %v", err)
	}
	t.Cleanup(func() {
		idx.Close()
	})
	return idx
}

func TestNewIndex(t *testing.T) {
	idx, err := NewIndex()
	if err != nil {
		t.Fatalf("NewIndex() error = %v", err)
	}
	defer idx.Close()
}

func TestIndexItem(t *testing.T) {
	idx := setupTestIndex(t)

	b := &item.Item{
		ID:    "abc1",
		Title: "Authentication System",
		Body:  "Implement JWT tokens for user authentication",
	}

	err := idx.IndexItem(b)
	if err != nil {
		t.Fatalf("IndexBean() error = %v", err)
	}

	// Search should find by title
	ids, _, err := idx.Search("Authentication", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}
	if len(ids) != 1 {
		t.Errorf("Search() returned %d results, want 1", len(ids))
	}
}

func TestSearch_MatchTitle(t *testing.T) {
	idx := setupTestIndex(t)

	items := []*item.Item{
		{ID: "aaa1", Title: "User Authentication", Body: "Login system"},
		{ID: "bbb2", Title: "Database Schema", Body: "Table definitions"},
		{ID: "ccc3", Title: "API Endpoints", Body: "REST interface"},
	}

	for _, b := range items {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	ids, _, err := idx.Search("Authentication", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 1 || ids[0] != "aaa1" {
		t.Errorf("Search(Authentication) = %v, want [aaa1]", ids)
	}
}

func TestSearch_MatchBody(t *testing.T) {
	idx := setupTestIndex(t)

	items := []*item.Item{
		{ID: "aaa1", Title: "Feature A", Body: "Implement JWT tokens"},
		{ID: "bbb2", Title: "Feature B", Body: "Add database migrations"},
		{ID: "ccc3", Title: "Feature C", Body: "Update UI components"},
	}

	for _, b := range items {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	ids, _, err := idx.Search("JWT", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 1 || ids[0] != "aaa1" {
		t.Errorf("Search(JWT) = %v, want [aaa1]", ids)
	}
}

func TestSearch_MatchSlug(t *testing.T) {
	idx := setupTestIndex(t)

	items := []*item.Item{
		{ID: "aaa1", Slug: "auth-feature", Title: "Feature A", Body: "Some content"},
		{ID: "bbb2", Slug: "database-migration", Title: "Feature B", Body: "Other content"},
		{ID: "ccc3", Slug: "ui-update", Title: "Feature C", Body: "More content"},
	}

	for _, b := range items {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	// Search by slug content
	ids, _, err := idx.Search("auth", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 1 || ids[0] != "aaa1" {
		t.Errorf("Search(auth) = %v, want [aaa1]", ids)
	}
}

func TestSearch_MultipleResults(t *testing.T) {
	idx := setupTestIndex(t)

	items := []*item.Item{
		{ID: "aaa1", Title: "User Login", Body: "Authentication flow"},
		{ID: "bbb2", Title: "User Registration", Body: "Sign up form"},
		{ID: "ccc3", Title: "Admin Panel", Body: "Dashboard"},
	}

	for _, b := range items {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	ids, _, err := idx.Search("User", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 2 {
		t.Errorf("Search(User) returned %d results, want 2", len(ids))
	}
}

func TestSearch_NoResults(t *testing.T) {
	idx := setupTestIndex(t)

	b := &item.Item{
		ID:    "abc1",
		Title: "Test Bean",
		Body:  "Some content",
	}
	if err := idx.IndexItem(b); err != nil {
		t.Fatalf("IndexBean() error = %v", err)
	}

	ids, _, err := idx.Search("nonexistent", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 0 {
		t.Errorf("Search(nonexistent) = %v, want []", ids)
	}
}

func TestSearch_EmptyQuery(t *testing.T) {
	idx := setupTestIndex(t)

	b := &item.Item{
		ID:    "abc1",
		Title: "Test Bean",
		Body:  "Some content",
	}
	if err := idx.IndexItem(b); err != nil {
		t.Fatalf("IndexBean() error = %v", err)
	}

	// Empty query returns no results (Bleve matches nothing)
	ids, _, err := idx.Search("", 10, 0)
	if err != nil {
		t.Fatalf("Search('') error = %v", err)
	}
	if len(ids) != 0 {
		t.Errorf("Search('') = %v, want []", ids)
	}
}

func TestSearch_BooleanQuery(t *testing.T) {
	idx := setupTestIndex(t)

	items := []*item.Item{
		{ID: "aaa1", Title: "User Authentication", Body: "Login with password"},
		{ID: "bbb2", Title: "User Registration", Body: "Create account"},
		{ID: "ccc3", Title: "Admin Authentication", Body: "Admin login"},
	}

	for _, b := range items {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	// Two plain terms: an OR, so aaa1 (both terms) is among the hits.
	ids, _, err := idx.Search("User Authentication", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	// Should match aaa1 (has both terms)
	found := false
	for _, id := range ids {
		if id == "aaa1" {
			found = true
			break
		}
	}
	if !found {
		t.Errorf("Search(User Authentication) = %v, expected to include aaa1", ids)
	}
}

func TestSearch_Wildcard(t *testing.T) {
	idx := setupTestIndex(t)

	items := []*item.Item{
		{ID: "aaa1", Title: "Authentication", Body: ""},
		{ID: "bbb2", Title: "Authorization", Body: ""},
		{ID: "ccc3", Title: "Automation", Body: ""},
	}

	for _, b := range items {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	// Search with wildcard - note: Bleve wildcards are case-sensitive and work on lowercase tokens
	ids, _, err := idx.Search("auth*", 10, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 2 {
		t.Errorf("Search(auth*) returned %d results, want 2 (Authentication, Authorization)", len(ids))
	}
}

func TestDeleteItem(t *testing.T) {
	idx := setupTestIndex(t)

	b := &item.Item{
		ID:    "abc1",
		Title: "Test Bean",
		Body:  "Some content",
	}
	if err := idx.IndexItem(b); err != nil {
		t.Fatalf("IndexBean() error = %v", err)
	}

	// Verify it's indexed
	ids, _, _ := idx.Search("Test", 10, 0)
	if len(ids) != 1 {
		t.Fatal("bean should be indexed before delete")
	}

	// Delete
	if err := idx.DeleteItem("abc1"); err != nil {
		t.Fatalf("DeleteBean() error = %v", err)
	}

	// Verify it's gone
	ids, _, _ = idx.Search("Test", 10, 0)
	if len(ids) != 0 {
		t.Errorf("Search after delete = %v, want []", ids)
	}
}

func TestIndexItem_Update(t *testing.T) {
	idx := setupTestIndex(t)

	// Index initial version
	b := &item.Item{
		ID:    "abc1",
		Title: "Original Title",
		Body:  "Original content",
	}
	if err := idx.IndexItem(b); err != nil {
		t.Fatalf("IndexBean() error = %v", err)
	}

	// Update the item
	b.Title = "Updated Title"
	b.Body = "Updated content"
	if err := idx.IndexItem(b); err != nil {
		t.Fatalf("IndexBean() update error = %v", err)
	}

	// Should find by new title
	ids, _, _ := idx.Search("Updated", 10, 0)
	if len(ids) != 1 || ids[0] != "abc1" {
		t.Errorf("Search(Updated) = %v, want [abc1]", ids)
	}

	// Should NOT find by old title
	ids, _, _ = idx.Search("Original", 10, 0)
	if len(ids) != 0 {
		t.Errorf("Search(Original) after update = %v, want []", ids)
	}
}

func TestSearch_Limit(t *testing.T) {
	idx := setupTestIndex(t)

	// Index many items
	for i := 0; i < 20; i++ {
		b := &item.Item{
			ID:    mustNewID(t),
			Title: "Test Bean",
			Body:  "Content",
		}
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexBean() error = %v", err)
		}
	}

	// Search with limit
	ids, _, err := idx.Search("Test", 5, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 5 {
		t.Errorf("Search with limit 5 returned %d results, want 5", len(ids))
	}
}

func TestSearch_DefaultLimit(t *testing.T) {
	idx := setupTestIndex(t)

	b := &item.Item{
		ID:    "abc1",
		Title: "Test",
		Body:  "",
	}
	if err := idx.IndexItem(b); err != nil {
		t.Fatalf("IndexBean() error = %v", err)
	}

	// Search with 0 limit should use default
	ids, _, err := idx.Search("Test", 0, 0)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(ids) != 1 {
		t.Errorf("Search with limit 0 (default) returned %d results, want 1", len(ids))
	}
}

// The query string syntax has +term and -term, but no AND/OR/NOT keywords
// and no grouping (beans-xa2j). Help texts must list only what works here.
func TestSearch_RequiredAndExcludedTerms(t *testing.T) {
	idx := setupTestIndex(t)
	for _, b := range []*item.Item{
		{ID: "aaa1", Title: "User Authentication"},
		{ID: "bbb2", Title: "User Registration"},
		{ID: "ccc3", Title: "Admin Authentication"},
	} {
		if err := idx.IndexItem(b); err != nil {
			t.Fatalf("IndexItem() error = %v", err)
		}
	}

	tests := []struct {
		query string
		want  []string
	}{
		{"+user +authentication", []string{"aaa1"}},
		{"user -authentication", []string{"bbb2"}},
		{"user authentication", []string{"aaa1", "bbb2", "ccc3"}},
		// AND is an ordinary word, not an operator: it adds an OR term.
		{"user AND authentication", []string{"aaa1", "bbb2", "ccc3"}},
	}
	for _, tt := range tests {
		ids, _, err := idx.Search(tt.query, 10, 0)
		if err != nil {
			t.Fatalf("Search(%q) error = %v", tt.query, err)
		}
		sort.Strings(ids)
		if !reflect.DeepEqual(ids, tt.want) {
			t.Errorf("Search(%q) = %v, want %v", tt.query, ids, tt.want)
		}
	}
}
