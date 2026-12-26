package web

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"regexp"
	"strings"
)

//go:embed dist/*
var distFS embed.FS

// notBuiltPage is what a binary without a frontend build answers on every
// route of the single-page app. dist/ then holds only .gitkeep, and a blank
// page would give no hint what is wrong.
const notBuiltPage = `<!doctype html><title>lif-serve</title><h1>Web UI not built</h1><p>This lif-serve binary was built without the frontend. Run <code>just build</code> in the lif repository and start the new binary.</p>`

// DistFS returns the embedded frontend filesystem, rooted at dist/.
func DistFS() (fs.FS, error) {
	return fs.Sub(distFS, "dist")
}

// Built reports whether this binary embeds a frontend build.
func Built() bool {
	fsys, err := DistFS()
	if err != nil {
		return false
	}
	return hasIndex(fsys)
}

func hasIndex(fsys fs.FS) bool {
	_, err := fs.Stat(fsys, "index.html")
	return err == nil
}

// Handler returns an http.Handler that serves the embedded SPA, see handlerFor.
// An embedded index.html that rewriteFor cannot handle is an error, as with
// HandlerForDir: the server fails at start.
func Handler() (http.Handler, error) {
	fsys, err := DistFS()
	if err != nil {
		return nil, err
	}
	return handlerFor(fsys)
}

// HandlerForDir serves the web UI build in dir instead of the embedded one
// (lif-serve --ui-dir). A dir without index.html, or with an index.html that
// rewriteFor cannot handle, is an error: the server refuses to start rather
// than serve a page that breaks behind a path prefix.
//
// The files are read through an os.Root, so a symlink in dir cannot lead out
// of it. The root stays open for the life of the process.
func HandlerForDir(dir string) (http.Handler, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, fmt.Errorf("--ui-dir %s: %w", dir, err)
	}
	fsys := root.FS()
	if !hasIndex(fsys) {
		return nil, fmt.Errorf("--ui-dir %s: no index.html", dir)
	}
	h, err := handlerFor(fsys)
	if err != nil {
		return nil, fmt.Errorf("--ui-dir %s: %w", dir, err)
	}
	return h, nil
}

// maxRouteDepth is the number of slashes below which no route of the app
// lies (/workspace/<id> has one). Deeper paths are not routes, and answering
// them would let a short request ask for a long page (see rewriteFor).
const maxRouteDepth = 8

// handlerFor serves the single-page app of fsys: a file of the build under its
// own path, a page the build prerendered (planning.html answers /planning),
// and index.html for every other route, which the client router resolves.
//
// A proxy may mount the UI under a prefix and strip it before the request
// reaches this server (tailscale serve --set-path, nginx proxy_pass with a
// trailing slash, Caddy handle_path). The server cannot know that prefix, so
// no page may name an asset or the app root by an absolute path. The pages the
// build prerendered are relative already; index.html is rewritten per request
// to point at the app root from the URL it answers (see rewriteFor).
func handlerFor(fsys fs.FS) (http.Handler, error) {
	fileServer := http.FileServer(http.FS(fsys))
	index, err := fs.ReadFile(fsys, "index.html")
	built := err == nil
	var rewrite func([]byte, int) []byte
	var policy string // of index.html; empty for the SvelteKit build
	if built {
		if rewrite, err = rewriteFor(index); err != nil {
			return nil, err
		}
		if !isSvelteKit(index) {
			policy = contentSecurityPolicy(index)
		}
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(r.URL.Path, "/")

		// A build holds no hidden file; one in the folder of --ui-dir (.git,
		// .env, an editor swap file) is not for the browser.
		for _, segment := range strings.Split(p, "/") {
			if strings.HasPrefix(segment, ".") {
				http.NotFound(w, r)
				return
			}
		}

		// Without a frontend build every route of the app answers with the
		// notice; only paths that name a file (missing assets) stay 404.
		if !built && !strings.Contains(p, ".") {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = io.WriteString(w, notBuiltPage)
			return
		}

		// A file of the build. A directory is no route and is never listed.
		if info, err := fs.Stat(fsys, p); err == nil && info.Mode().IsRegular() {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			if strings.HasSuffix(p, ".webmanifest") { // not in the type table of every system
				w.Header().Set("Content-Type", "application/manifest+json")
			}
			fileServer.ServeHTTP(w, r)
			return
		}

		// Actual missing file (e.g., missing .js, .css)
		if strings.Contains(p, ".") {
			http.NotFound(w, r)
			return
		}

		// A page the build prerendered. Not for a path with a trailing slash:
		// its relative links are written for the URL without one, and not for
		// /index, which is the fallback page itself and gets its base below.
		if p != "" && p != "index" && !strings.HasSuffix(p, "/") {
			if page, err := fs.ReadFile(fsys, p+".html"); err == nil {
				serveHTML(w, page)
				return
			}
		}

		// Any other route of the app. The depth is that of the URL the browser
		// holds, so a %2F in a segment is no level.
		depth := strings.Count(strings.TrimPrefix(r.URL.EscapedPath(), "/"), "/")
		if depth > maxRouteDepth {
			http.NotFound(w, r)
			return
		}
		if policy != "" {
			w.Header().Set("Content-Security-Policy", policy)
		}
		serveHTML(w, rewrite(index, depth))
	}), nil
}

// serveHTML answers 200 explicitly: behind gin's NoRoute the status is 404
// until a handler says otherwise.
func serveHTML(w http.ResponseWriter, body []byte) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// The page names assets by hashed file names, which change with a new
	// build: ask the server every time.
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

// rewriteFor names the rewrite that fits the build whose fallback page is
// index: a SvelteKit build (absolute "/_app/" assets) or a Vite build with
// base './' (relative assets, literal <head>). Any other page is an error.
func rewriteFor(index []byte) (func([]byte, int) []byte, error) {
	switch {
	case isSvelteKit(index):
		return rewriteSvelteKitIndex, nil
	case bytes.Contains(index, []byte("<head>")):
		return rewriteViteIndex, nil
	}
	return nil, errors.New(`index.html is no SvelteKit build and has no literal "<head>" for the <base href>`)
}

func isSvelteKit(index []byte) bool {
	return bytes.Contains(index, []byte(`"/_app/`))
}

// inlineScript matches a <script> element; group 1 holds its attributes,
// group 2 its text.
var inlineScript = regexp.MustCompile(`(?is)<script([^>]*)>(.*?)</script>`)

// contentSecurityPolicy is the policy of the Vite build whose page is index:
// scripts come from this server only, and the inline ones of the page (the
// first-paint theme) run by their hash, so an event handler or a script that
// the text of an item smuggles into the page does not run. Diagrams and the
// editor set inline styles, and a PDF or picture may come from any host.
func contentSecurityPolicy(index []byte) string {
	scripts := "'self'"
	// A browser hashes the text it parsed, with every line end as "\n".
	for _, m := range inlineScript.FindAllSubmatch(bytes.ReplaceAll(index, []byte("\r\n"), []byte("\n")), -1) {
		if !bytes.Contains(bytes.ToLower(m[1]), []byte("src=")) {
			sum := sha256.Sum256(m[2])
			scripts += " 'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
		}
	}
	return "default-src 'none'; script-src " + scripts + "; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: http: https:; media-src 'self' http: https:; font-src 'self'; " +
		"connect-src 'self' http: https:; worker-src 'self'; manifest-src 'self'; " +
		"base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
}

// rootPath is the path from a URL that has depth slashes below the app root
// to the app root, "." at the root and ".." one level down.
func rootPath(depth int) string {
	if depth == 0 {
		return "."
	}
	return strings.TrimSuffix(strings.Repeat("../", depth), "/")
}

// rewriteSvelteKitIndex turns the fallback page of the build, which names the
// app root by absolute paths, into one for a URL that has depth slashes below
// the app root: assets are "./_app/…" at the root and "../_app/…" one level
// down. The client needs the root as a path too, SvelteKit's base (empty in
// the build). It gets it from the page location, as the prerendered pages do.
func rewriteSvelteKitIndex(index []byte, depth int) []byte {
	root := rootPath(depth)
	index = bytes.ReplaceAll(index, []byte(`"/_app/`), []byte(`"`+root+`/_app/`))
	return bytes.ReplaceAll(index, []byte(`base: ""`), []byte(`base: new URL("`+root+`", location).pathname.slice(0, -1)`))
}

// rewriteViteIndex handles a Vite build with base './': a <base href> makes
// its relative assets and the router (document.baseURI) point at the app root.
// Fragment links (href="#x") resolve against that base, so they name the app
// root, not the page; the client handles in-page anchors itself.
func rewriteViteIndex(index []byte, depth int) []byte {
	return bytes.Replace(index, []byte("<head>"), []byte(`<head><base href="`+rootPath(depth)+`/">`), 1)
}
