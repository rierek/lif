package pkg_test

import (
	"os/exec"
	"strings"
	"testing"
)

const module = "github.com/rierek/lif/"

// TestCoreImportsNoHubPackage guards the files-only mode: the item core must
// run without the hub (worktrees, agent sessions, terminal, ports, forge), so
// no core package may import a hub package, directly or through another one.
func TestCoreImportsNoHubPackage(t *testing.T) {
	core := []string{"pkg/item", "pkg/config", "pkg/itemcore", "pkg/itemgraph", "pkg/roadmap", "pkg/candidates", "pkg/integrity"}
	hub := []string{"internal/agent", "internal/worktree", "internal/terminal", "internal/portalloc", "pkg/forge"}

	args := []string{"list", "-deps", "-f", "{{.ImportPath}} {{join .Imports \" \"}}"}
	for _, p := range core {
		args = append(args, module+p)
	}
	out, err := exec.Command("go", args...).Output()
	if err != nil {
		t.Fatalf("go list: %v", err)
	}
	imports := map[string][]string{}
	for _, line := range strings.Split(strings.TrimSpace(string(out)), "\n") {
		f := strings.Fields(line)
		imports[f[0]] = f[1:]
	}

	isHub := func(path string) bool {
		for _, h := range hub {
			if path == module+h || strings.HasPrefix(path, module+h+"/") {
				return true
			}
		}
		return false
	}
	for _, p := range core {
		// Walk the import graph from p; prev records the way to each package.
		root := module + p
		prev := map[string]string{root: ""}
		queue := []string{root}
		for len(queue) > 0 {
			cur := queue[0]
			queue = queue[1:]
			for _, dep := range imports[cur] {
				if _, seen := prev[dep]; seen {
					continue
				}
				prev[dep] = cur
				if isHub(dep) {
					var chain []string
					for at := dep; at != ""; at = prev[at] {
						chain = append([]string{at}, chain...)
					}
					t.Errorf("%s imports hub package %s: %s", p, strings.TrimPrefix(dep, module), strings.Join(chain, " -> "))
				}
				queue = append(queue, dep)
			}
		}
	}
}
