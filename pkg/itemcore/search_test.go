package itemcore

import (
	"os"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

func TestSearch(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	// Create items with searchable content
	items := []*item.Item{
		{ID: "aaa1", Slug: "auth", Title: "User Authentication", Body: "Implement login system"},
		{ID: "bbb2", Slug: "db", Title: "Database Schema", Body: "Create tables for users"},
		{ID: "ccc3", Slug: "api", Title: "API Endpoints", Body: "REST interface for authentication"},
	}

	for _, b := range items {
		if err := core.Create(b); err != nil {
			t.Fatalf("Create() error = %v", err)
		}
	}

	// Search by title
	results, err := core.Search("Authentication")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 2 {
		t.Errorf("Search(Authentication) returned %d results, want 2", len(results))
	}
}

func TestSearch_ByBody(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	items := []*item.Item{
		{ID: "aaa1", Title: "Feature A", Body: "Implement JWT tokens"},
		{ID: "bbb2", Title: "Feature B", Body: "Add database migrations"},
	}

	for _, b := range items {
		if err := core.Create(b); err != nil {
			t.Fatalf("Create() error = %v", err)
		}
	}

	results, err := core.Search("JWT")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 1 || results[0].ID != "aaa1" {
		t.Errorf("Search(JWT) = %v, want [aaa1]", results)
	}
}

func TestSearch_LazyInit(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	// Create an item first (before any search)
	b := &item.Item{
		ID:    "abc1",
		Title: "Test Bean",
		Body:  "Content",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	// Search should lazily initialize the index and index existing items
	results, err := core.Search("Test")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 1 {
		t.Errorf("Search(Test) returned %d results, want 1 (lazy init should index existing beans)", len(results))
	}
}

func TestSearch_CreateUpdatesIndex(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	// Initialize search index by doing a search first
	_, _ = core.Search("anything")

	// Create a new item
	b := &item.Item{
		ID:    "new1",
		Title: "New Bean",
		Body:  "Fresh content",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	// Search should find the new item
	results, err := core.Search("Fresh")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 1 || results[0].ID != "new1" {
		t.Errorf("Search(Fresh) = %v, want [new1]", results)
	}
}

func TestSearch_UpdateUpdatesIndex(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	// Create and index an item
	b := &item.Item{
		ID:    "upd1",
		Title: "Original Title",
		Body:  "Original content",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	// Initialize index
	_, _ = core.Search("Original")

	// Update the item
	b.Title = "Updated Title"
	b.Body = "Modified content"
	if err := core.Update(b, nil); err != nil {
		t.Fatalf("Update() error = %v", err)
	}

	// Search should find by new content
	results, err := core.Search("Modified")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 1 || results[0].ID != "upd1" {
		t.Errorf("Search(Modified) = %v, want [upd1]", results)
	}
}

func TestSearch_DeleteUpdatesIndex(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	// Create and index an item
	b := &item.Item{
		ID:    "del1",
		Title: "To Delete",
		Body:  "Unique keyword deleteme",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	// Initialize index
	results, _ := core.Search("deleteme")
	if len(results) != 1 {
		t.Fatal("bean should be indexed before delete")
	}

	// Delete the item
	if err := core.Delete("del1", nil); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}

	// Search should NOT find the deleted item
	results, err := core.Search("deleteme")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 0 {
		t.Errorf("Search(deleteme) after delete = %v, want []", results)
	}
}

func TestSearch_LoadRebuildsIndex(t *testing.T) {
	core, itemsDir := setupTestCore(t)
	defer core.Close()

	// Create an item
	b := &item.Item{
		ID:    "abc1",
		Title: "Initial Bean",
		Body:  "Content",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	// Initialize index
	_, _ = core.Search("Initial")

	// Write a new item file directly (simulating external change)
	content := `---
title: External Bean
status: todo
---

External content keyword.
`
	if err := writeTestFile(itemsDir, "ext1--external.md", content); err != nil {
		t.Fatalf("failed to write test file: %v", err)
	}

	// Reload from disk
	if err := core.Load(); err != nil {
		t.Fatalf("Load() error = %v", err)
	}

	// Search should find the externally added item
	results, err := core.Search("External")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 1 || results[0].ID != "ext1" {
		t.Errorf("Search(External) = %v, want [ext1]", results)
	}
}

func TestSearch_NoResults(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	b := &item.Item{
		ID:    "abc1",
		Title: "Test Bean",
		Body:  "Content",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	results, err := core.Search("nonexistent")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	if len(results) != 0 {
		t.Errorf("Search(nonexistent) = %v, want []", results)
	}
}

func TestClose_ClosesSearchIndex(t *testing.T) {
	core, _ := setupTestCore(t)

	// Create an item and search to initialize index
	b := &item.Item{
		ID:    "abc1",
		Title: "Test Bean",
		Body:  "Content",
	}
	if err := core.Create(b); err != nil {
		t.Fatalf("Create() error = %v", err)
	}

	_, _ = core.Search("Test")

	// Close should not error
	if err := core.Close(); err != nil {
		t.Errorf("Close() error = %v", err)
	}
}

// Helper to write test files
func writeTestFile(dir, name, content string) error {
	return os.WriteFile(dir+"/"+name, []byte(content), 0644)
}

// Partial words and wildcards: the word index alone finds neither "team" in
// "Teams" nor "Bei*" (capital) in "Beispiel-Plugin".
func TestSearch_PartialWordAndWildcard(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	for _, b := range []*item.Item{
		{ID: "aaa1", Title: "Teams und Rechte"},
		{ID: "bbb2", Title: "Beispiel-Plugin"},
		{ID: "ccc3", Title: "Plugin-Sandbox"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatalf("Create() error = %v", err)
		}
	}

	for query, want := range map[string][]string{
		"team":      {"aaa1"},
		"Teams":     {"aaa1"},
		"Bei*":      {"bbb2"},
		"beispiel":  {"bbb2"},
		"Plug*":     {"bbb2", "ccc3"},
		"Te?ms":     {"aaa1"},
		"nomatch*x": nil,
	} {
		results, err := core.Search(query)
		if err != nil {
			t.Fatalf("Search(%q) error = %v", query, err)
		}
		got := map[string]bool{}
		for _, r := range results {
			got[r.ID] = true
		}
		if len(got) != len(want) {
			t.Errorf("Search(%q) = %v, want %v", query, got, want)
			continue
		}
		for _, id := range want {
			if !got[id] {
				t.Errorf("Search(%q) = %v, want %v", query, got, want)
			}
		}
	}
}

func TestSearch_InvalidQueryNamesText(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	_, err := core.Search(`"unterminated`)
	if err == nil {
		t.Fatal("Search() error = nil, want a parse error")
	}
	if !strings.Contains(err.Error(), `"unterminated`) {
		t.Errorf("error %q does not name the query text", err)
	}
}
