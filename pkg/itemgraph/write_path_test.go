package itemgraph

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestOnlyWriteUpdateWritesAnExistingItem guards the one write path: gates and
// after hooks run in writeUpdate, so a second call of Core.Update in this
// package is a write without them. No behaviour shows such a bypass for a link
// change, which no hook watches today, so the source is what the test reads.
func TestOnlyWriteUpdateWritesAnExistingItem(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	var callers []string
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(token.NewFileSet(), name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range f.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok {
				continue
			}
			ast.Inspect(fn, func(n ast.Node) bool {
				update, ok := n.(*ast.SelectorExpr)
				if !ok || update.Sel.Name != "Update" {
					return true
				}
				if core, ok := update.X.(*ast.SelectorExpr); ok && core.Sel.Name == "Core" {
					callers = append(callers, fn.Name.Name)
				}
				return true
			})
		}
	}
	if !slices.Equal(callers, []string{"writeUpdate"}) {
		t.Errorf("Core.Update is called by %v, want writeUpdate only", callers)
	}
}
