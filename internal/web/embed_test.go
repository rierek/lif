package web

import (
	"crypto/sha256"
	"encoding/base64"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/gin-gonic/gin"
)

func get(h http.Handler, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

func mustHandler(t *testing.T, fsys fs.FS) http.Handler {
	t.Helper()
	h, err := handlerFor(fsys)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

// viteBuild is the shape of a Vite build with base './': relative assets and
// the literal <head> of the source index.html.
func viteBuild() fstest.MapFS {
	return fstest.MapFS{
		"index.html":          {Data: []byte(`<!doctype html><html><head><meta charset="utf-8"><script type="module" src="./assets/index-abc.js"></script></head><body><div id="root"></div></body></html>`)},
		"assets/index-abc.js": {Data: []byte("export {}")},
	}
}

// resolve is what a browser does with ref on the page at pagePath: the
// <base href> of the page, when there is one, comes first.
func resolve(t *testing.T, pagePath, body, ref string) string {
	t.Helper()
	page, err := url.Parse("http://lif.test" + pagePath)
	if err != nil {
		t.Fatal(err)
	}
	if _, after, ok := strings.Cut(body, `<base href="`); ok {
		href, _, _ := strings.Cut(after, `"`)
		if page, err = page.Parse(href); err != nil {
			t.Fatal(err)
		}
	}
	u, err := page.Parse(ref)
	if err != nil {
		t.Fatal(err)
	}
	out := u.EscapedPath()
	if u.Fragment != "" {
		out += "#" + u.Fragment
	}
	return out
}

func TestHandlerWithoutBuild(t *testing.T) {
	h := mustHandler(t, fstest.MapFS{})

	for _, path := range []string{"/", "/items/x"} {
		t.Run("serves the notice for "+path, func(t *testing.T) {
			rec := get(h, path)
			if rec.Code != http.StatusServiceUnavailable {
				t.Errorf("status = %d, want 503", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
				t.Errorf("Content-Type = %q, want text/html; charset=utf-8", ct)
			}
			if body := rec.Body.String(); !strings.Contains(body, "<h1>Web UI not built</h1>") || !strings.Contains(body, "just build") {
				t.Errorf("body does not carry the notice: %q", body)
			}
		})
	}

	t.Run("keeps 404 for a missing asset", func(t *testing.T) {
		if rec := get(h, "/x.js"); rec.Code != http.StatusNotFound {
			t.Errorf("status = %d, want 404", rec.Code)
		}
	})
}

func TestHandlerServesWhatTheBuildHolds(t *testing.T) {
	h := mustHandler(t, viteBuild())

	t.Run("a file is served as it is", func(t *testing.T) {
		if rec := get(h, "/assets/index-abc.js"); rec.Code != http.StatusOK || rec.Body.String() != "export {}" {
			t.Errorf("status %d, body %q; want the file", rec.Code, rec.Body.String())
		}
	})

	t.Run("a directory is a route of the app, not a listing", func(t *testing.T) {
		rec := get(h, "/assets")
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `<div id="root">`) || strings.Contains(rec.Body.String(), "<a href") {
			t.Errorf("status %d, body %q; want the app page", rec.Code, rec.Body.String())
		}
	})

	t.Run("a missing file is 404", func(t *testing.T) {
		if rec := get(h, "/missing.js"); rec.Code != http.StatusNotFound {
			t.Errorf("status = %d, want 404", rec.Code)
		}
	})

	t.Run("a path deeper than any route is 404", func(t *testing.T) {
		if rec := get(h, "/"+strings.Repeat("a/", maxRouteDepth+1)+"b"); rec.Code != http.StatusNotFound {
			t.Errorf("status = %d, want 404", rec.Code)
		}
		if rec := get(h, "/"+strings.Repeat("a/", maxRouteDepth)+"b"); rec.Code != http.StatusOK {
			t.Errorf("status = %d at the limit, want 200", rec.Code)
		}
	})
}

// serve.go mounts the handler as gin's NoRoute, where a response that sets no
// status is a 404.
func TestHandlerAnswers200BehindGinNoRoute(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.NoRoute(gin.WrapH(mustHandler(t, viteBuild())))

	for _, path := range []string{"/", "/items", "/items/abc", "/assets/index-abc.js"} {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Errorf("%s: status = %d, want 200", path, rec.Code)
		}
	}
}

// A proxy may strip a prefix, so the page names the app root relative to the
// URL it answers, by a <base href>.
func TestPageGetsABaseHrefAtEveryDepth(t *testing.T) {
	h := mustHandler(t, viteBuild())

	cases := []struct{ path, base string }{
		{"/", "./"},
		{"/items", "./"},
		{"/items/abc", "../"},
		{"/items/abc/x", "../../"},
		{"/items/", "../"},        // a trailing slash is a level
		{"/items/abc/", "../../"}, // see above
		{"/items/a%2Fb", "../"},   // the browser sees one level
		{"/a%2Fb%2Fc/d", "../"},   // %2F never counts
	}
	for _, tt := range cases {
		t.Run(tt.path, func(t *testing.T) {
			rec := get(h, tt.path)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
				t.Errorf("Content-Type = %q, want text/html; charset=utf-8", ct)
			}
			if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
				t.Errorf("Cache-Control = %q, want no-cache", cc)
			}
			body := rec.Body.String()
			if want := `<head><base href="` + tt.base + `">`; !strings.Contains(body, want) {
				t.Fatalf("body lacks %q: %s", want, body)
			}
			if n := strings.Count(body, "<base "); n != 1 {
				t.Errorf("body has %d <base> tags, want 1", n)
			}

			// What the browser asks for must be what the build holds.
			asset := resolve(t, tt.path, body, "./assets/index-abc.js")
			if asset != "/assets/index-abc.js" {
				t.Fatalf("asset resolves to %q, want /assets/index-abc.js", asset)
			}
			if rec := get(h, asset); rec.Code != http.StatusOK {
				t.Errorf("GET %s = %d, want 200", asset, rec.Code)
			}

			// A fragment link names the app root, not the page.
			if frag := resolve(t, tt.path, body, "#x"); frag != "/#x" {
				t.Errorf("#x resolves to %q, want /#x", frag)
			}
		})
	}
}

// A build whose index.html has no literal <head> fails at start; serving it
// would break the page behind a path prefix without a sign why.
func TestHandlerRefusesAnIndexItCannotRewrite(t *testing.T) {
	fsys := viteBuild()
	fsys["index.html"] = &fstest.MapFile{Data: []byte(`<html><head lang="en"><script src="./assets/index-abc.js"></script></head></html>`)}
	if _, err := handlerFor(fsys); err == nil || !strings.Contains(err.Error(), "<head>") {
		t.Fatalf("handlerFor error = %v, want one that names <head>", err)
	}
}

func TestHandlerForDir(t *testing.T) {
	write := func(t *testing.T, index string) string {
		dir := t.TempDir()
		if index != "" {
			if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(index), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		return dir
	}

	t.Run("serves a Vite build from disk", func(t *testing.T) {
		h, err := HandlerForDir(write(t, string(viteBuild()["index.html"].Data)))
		if err != nil {
			t.Fatal(err)
		}
		if body := get(h, "/items/abc").Body.String(); !strings.Contains(body, `<base href="../">`) {
			t.Errorf("no <base href> in %s", body)
		}
	})
	t.Run("fails without index.html", func(t *testing.T) {
		if _, err := HandlerForDir(write(t, "")); err == nil || !strings.Contains(err.Error(), "no index.html") {
			t.Errorf("error = %v, want no index.html", err)
		}
	})
	t.Run("fails when the <head> does not match", func(t *testing.T) {
		if _, err := HandlerForDir(write(t, `<html><head lang="en"></head></html>`)); err == nil {
			t.Error("no error for an index.html without a literal <head>")
		}
	})
}

// /index is the page under another name: it gets its <base href> like any
// other route.
func TestIndexPathIsARouteNotARawFile(t *testing.T) {
	h := mustHandler(t, viteBuild())
	body := get(h, "/index").Body.String()
	if !strings.Contains(body, `<base href="./">`) {
		t.Errorf("/index has no <base href>: %s", body)
	}
}

func TestUIFilesAreServedWithNosniff(t *testing.T) {
	h := mustHandler(t, viteBuild())
	for _, path := range []string{"/assets/index-abc.js", "/items/abc"} {
		if got := get(h, path).Header().Get("X-Content-Type-Options"); got != "nosniff" {
			t.Errorf("%s: X-Content-Type-Options = %q, want nosniff", path, got)
		}
	}
}

func TestHandlerForDirStaysInsideTheDir(t *testing.T) {
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "secret.txt"), []byte("SECRET"), 0o644); err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	for name, data := range map[string]string{"index.html": string(viteBuild()["index.html"].Data), ".env": "TOKEN=1"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ".git", "config"), []byte("[core]"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "secret.txt"), filepath.Join(dir, "leak.txt")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, "linked")); err != nil {
		t.Fatal(err)
	}
	h, err := HandlerForDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/.env", "/.git/config", "/assets/../.env", "/leak.txt", "/linked/secret.txt"} {
		rec := get(h, path)
		if strings.Contains(rec.Body.String(), "SECRET") || strings.Contains(rec.Body.String(), "TOKEN") || strings.Contains(rec.Body.String(), "[core]") {
			t.Errorf("%s leaked: %s", path, rec.Body.String())
		}
		if rec.Code == http.StatusOK && !strings.Contains(rec.Body.String(), "<base href") {
			t.Errorf("%s: status 200 with a body that is not the app page", path)
		}
	}
}

// The policy names the inline script of the page by its hash.
func TestPageGetsAContentSecurityPolicy(t *testing.T) {
	const script = "\nvar a = 1;\n"
	fsys := viteBuild()
	page := strings.Replace(string(fsys["index.html"].Data), "<head>", "<head>\r\n<script>"+strings.ReplaceAll(script, "\n", "\r\n")+"</script>", 1)
	fsys["index.html"] = &fstest.MapFile{Data: []byte(page)}
	h := mustHandler(t, fsys)

	sum := sha256.Sum256([]byte(script))
	want := "default-src 'none'; script-src 'self' 'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: http: https:; media-src 'self' http: https:; font-src 'self'; connect-src 'self' http: https:; " +
		"worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
	for _, path := range []string{"/", "/items/abc", "/index"} {
		if got := get(h, path).Header().Get("Content-Security-Policy"); got != want {
			t.Errorf("GET %s: policy\n%s\nwant\n%s", path, got, want)
		}
	}
}

func TestManifestHasItsOwnContentType(t *testing.T) {
	fsys := viteBuild()
	fsys["manifest.webmanifest"] = &fstest.MapFile{Data: []byte("{}")}
	rec := get(mustHandler(t, fsys), "/manifest.webmanifest")
	if got := rec.Header().Get("Content-Type"); rec.Code != http.StatusOK || got != "application/manifest+json" {
		t.Errorf("status %d, Content-Type %q, want application/manifest+json", rec.Code, got)
	}
}

func TestDistFS(t *testing.T) {
	t.Run("returns filesystem rooted at dist", func(t *testing.T) {
		fsys, err := DistFS()
		if err != nil {
			t.Fatalf("DistFS() error = %v", err)
		}
		if fsys == nil {
			t.Error("DistFS() returned nil filesystem")
		}
	})
}

// The browser keeps a file that is named after its content and asks again for
// everything else. An answer without the file is never kept: after an update a
// tab may ask for a file that is gone, or that the next build brings back.
func TestCaching(t *testing.T) {
	const forever = "private, max-age=31536000, immutable"
	fsys := viteBuild()
	for _, name := range []string{"assets/index-DyTs3iML.js", "assets/_basePickBy-B-_Q3x1a.js", "assets/geist-latin-BgDaEnEv.woff2", "assets/plain.js", "icons/icon-DyTs3iML.png", "licences.txt"} {
		fsys[name] = &fstest.MapFile{Data: []byte("x")}
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, fsys); err != nil {
		t.Fatal(err)
	}
	fromDir, err := HandlerForDir(dir)
	if err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		path   string
		status int
		want   string
	}{
		{"/", 200, "no-cache"},
		{"/items/abc", 200, "no-cache"},
		{"/assets/index-DyTs3iML.js", 200, forever},
		{"/assets/_basePickBy-B-_Q3x1a.js", 200, forever},
		{"/assets/geist-latin-BgDaEnEv.woff2", 200, forever},
		{"/assets/plain.js", 200, "no-cache"},
		{"/icons/icon-DyTs3iML.png", 200, "no-cache"},
		{"/licences.txt", 200, "no-cache"},
		{"/assets/index-00000000.js", 404, "no-store"},
		{"/assets/index-DyTs3iML.js/", 404, "no-store"},
		{"/assets/index-DyTs3iML", 200, "no-cache"}, // a route: the page
		{"/.env", 404, "no-store"},
	}
	for name, h := range map[string]http.Handler{"embedded": mustHandler(t, fsys), "--ui-dir": fromDir} {
		for _, tt := range cases {
			rec := get(h, tt.path)
			if got := rec.Header().Get("Cache-Control"); rec.Code != tt.status || got != tt.want {
				t.Errorf("%s %s: status %d, Cache-Control %q; want %d, %q", name, tt.path, rec.Code, got, tt.status, tt.want)
			}
		}
	}
}

// linked matches the files that the page names: scripts, style sheets, icons.
var linked = regexp.MustCompile(`(?:src|href)="([^"]+)"`)

// files lists the files of fsys, sorted.
func files(t *testing.T, fsys fs.FS) []string {
	t.Helper()
	var names []string
	err := fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			names = append(names, name)
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return names
}

// The build this binary embeds is whole. CI embeds one before it runs the
// tests; a plain checkout has none.
func TestEmbeddedBuild(t *testing.T) {
	if !Built() {
		t.Skip("no web UI is embedded: run just build")
	}
	h, err := Handler()
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/", "/items/abc"} {
		body := get(h, path).Body.String()
		if n := strings.Count(body, "<base "); n != 1 {
			t.Errorf("%s: %d <base> tags, want 1", path, n)
		}
		if !strings.Contains(body, `<script type="module"`) {
			t.Errorf("%s names no module script: %s", path, body)
		}
		for _, m := range linked.FindAllStringSubmatch(body, -1) {
			if file := resolve(t, path, body, m[1]); get(h, file).Code != http.StatusOK {
				t.Errorf("%s names %s, which the build lacks; an old build is embedded? Run just build", path, file)
			}
		}
	}
	// go:embed leaves files out by their names, without an error: compare with
	// the folder, and ask the server for each file.
	embedded, err := DistFS()
	if err != nil {
		t.Fatal(err)
	}
	onDisk := os.DirFS("dist")
	want, got := files(t, onDisk), files(t, embedded)
	if !slices.Equal(want, got) { // the loop below names each missing one
		t.Errorf("the binary holds %d files, dist/ %d", len(got), len(want))
	}
	for _, name := range want {
		if name == ".gitkeep" || name == "index.html" { // no file of the build; the page, checked above
			continue
		}
		data, err := fs.ReadFile(onDisk, name)
		if err != nil {
			t.Fatal(err)
		}
		rec := get(h, "/"+name)
		if rec.Code != http.StatusOK || rec.Body.String() != string(data) {
			t.Errorf("/%s: status %d, %d bytes; want the file with %d", name, rec.Code, rec.Body.Len(), len(data))
		}
		if strings.HasPrefix(name, "assets/") && !hashedAsset.MatchString(name) {
			t.Errorf("%s has no hash in its name, so browsers do not keep it", name)
		}
	}
	rec := get(h, "/licences.txt")
	if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Body.String(), "Licences of the third-party software in the lif web UI") {
		t.Errorf("/licences.txt: status %d, body %.80q; an old build is embedded? Run just build", rec.Code, rec.Body.String())
	}
}
