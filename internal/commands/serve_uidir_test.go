package commands

import (
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

const viteIndex = `<!doctype html><html><head><meta charset="utf-8"><script type="module" src="./assets/app.js"></script></head><body><div id="root"></div></body></html>`

// writeViteBuild writes the shape of a Vite build with base './' into a new
// directory and returns it.
func writeViteBuild(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{"index.html": viteIndex, "assets/app.js": "export {}"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// --ui-dir serves the build in the directory, and a path under /api/ without
// a route is a 404 with it as without it, never the app shell.
func TestServeUIDir(t *testing.T) {
	for _, tt := range []struct {
		name  string
		files bool // agent.enabled: false
	}{
		{"with agent", false},
		{"files-only", true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			p := startServeProcessWith(t, func(project, home string) {
				if tt.files {
					if err := os.WriteFile(filepath.Join(project, ".lif.yml"), []byte("agent:\n  enabled: false\n"), 0o644); err != nil {
						t.Fatal(err)
					}
				}
			}, "--ui-dir", writeViteBuild(t))

			if !strings.Contains(p.log, "[lif] Web UI: serving the build in ") {
				t.Errorf("startup log lacks the web UI line:\n%s", p.log)
			}
			if strings.Contains(p.log, "not built into this binary") {
				t.Errorf("startup log warns about the embedded build:\n%s", p.log)
			}

			for path, base := range map[string]string{"/": "./", "/items/abc": "../", "/items/abc/x": "../../"} {
				code, body, _ := p.do(t, http.MethodGet, path, "", "", "")
				if code != http.StatusOK || !strings.Contains(body, `<head><base href="`+base+`">`) {
					t.Errorf("GET %s = %d, want 200 with <base href=%q>: %s", path, code, base, body)
				}
			}
			if code, _, _ := p.do(t, http.MethodGet, "/assets/app.js", "", "", ""); code != http.StatusOK {
				t.Errorf("GET /assets/app.js = %d, want 200", code)
			}

			code, body, _ := p.do(t, http.MethodGet, "/api/nothing-here", "", "", "")
			if code != http.StatusNotFound || strings.Contains(body, "<base") {
				t.Errorf("GET /api/nothing-here = %d %q, want 404 without the app shell", code, body)
			}

			if tt.files {
				_, index, _ := p.do(t, http.MethodGet, "/", "", "", "")
				for _, route := range []string{"/api/terminal", "/api/attachments"} {
					if strings.Contains(index, route) {
						t.Errorf("index links %s in files-only mode", route)
					}
					if code, _, _ := p.do(t, http.MethodGet, route, "", "", ""); code != http.StatusNotFound {
						t.Errorf("GET %s = %d in files-only mode, want 404", route, code)
					}
				}
			}
		})
	}
}

// A build that cannot be served fails before the server binds anything.
func TestServeUIDirFailsAtStart(t *testing.T) {
	bin := serveTestBinary(t)
	badHead := t.TempDir()
	if err := os.WriteFile(filepath.Join(badHead, "index.html"), []byte(`<html><head lang="en"></head></html>`), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct{ name, dir, want string }{
		{"missing directory", filepath.Join(t.TempDir(), "nope"), "no such file or directory"},
		{"index without a literal <head>", badHead, `literal "<head>"`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			project := t.TempDir()
			store := filepath.Join(project, ".lif")
			if err := os.MkdirAll(store, 0o755); err != nil {
				t.Fatal(err)
			}
			cmd := exec.Command(bin, "--lif-path", store, "--port", "0", "--ui-dir", tt.dir)
			cmd.Dir = project
			cmd.Env = append(os.Environ(), "HOME="+t.TempDir())
			out, err := cmd.CombinedOutput()
			if err == nil || !strings.Contains(string(out), tt.want) {
				t.Errorf("lif-serve --ui-dir %s: err = %v, output %q, want a failure that says %q", tt.dir, err, out, tt.want)
			}
		})
	}
}
