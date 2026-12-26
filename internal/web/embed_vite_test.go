package web

import (
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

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

// A Vite build with base './' needs a <base href> that names the app root from
// the URL it answers, at every depth the proxy may strip a prefix from.
func TestViteBuildGetsABaseHrefAtEveryDepth(t *testing.T) {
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

// The two builds are told apart by what their index.html holds, not by what a
// SvelteKit rewrite leaves untouched.
func TestHandlerTellsSvelteKitAndViteApart(t *testing.T) {
	t.Run("SvelteKit build is rewritten without a base tag", func(t *testing.T) {
		body := get(mustHandler(t, build()), "/workspace/abc").Body.String()
		if strings.Contains(body, "<base ") {
			t.Errorf("SvelteKit page got a <base>: %s", body)
		}
	})
	t.Run("SvelteKit page with a <head> stays SvelteKit", func(t *testing.T) {
		fsys := build()
		fsys["index.html"] = &fstest.MapFile{Data: []byte(`<head>` + string(fsys["index.html"].Data))}
		body := get(mustHandler(t, fsys), "/workspace/abc").Body.String()
		if strings.Contains(body, "<base ") || !strings.Contains(body, `href="../_app/entry.js"`) {
			t.Errorf("page is not rewritten as SvelteKit: %s", body)
		}
	})
	t.Run("Vite build keeps its asset paths", func(t *testing.T) {
		body := get(mustHandler(t, viteBuild()), "/items/abc").Body.String()
		if !strings.Contains(body, `src="./assets/index-abc.js"`) {
			t.Errorf("Vite page lost its relative asset path: %s", body)
		}
	})
}

// A build whose index.html fits neither shape fails at start; serving it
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

// /index is the fallback page under another name: it gets its <base href> like
// any other route, and a Vite build has no prerendered page to answer it.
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

// The policy names the inline script of the page by its hash; the SvelteKit
// build, whose inline scripts change, gets none.
func TestViteBuildGetsAContentSecurityPolicy(t *testing.T) {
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

	if got := get(mustHandler(t, build()), "/workspace/abc").Header().Get("Content-Security-Policy"); got != "" {
		t.Errorf("the SvelteKit build got the policy %q", got)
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
