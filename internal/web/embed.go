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

// all: takes the files whose names start with "_" or "." too; without it a
// chunk with such a name would be missing in the binary alone.
//
//go:embed all:dist
var distFS embed.FS

// notBuiltPage is what a binary without a web UI build answers on every
// route of the single-page app. dist/ then holds only .gitkeep, and a blank
// page would give no hint what is wrong.
const notBuiltPage = `<!doctype html><title>lif-serve</title><h1>Web UI not built</h1><p>This lif-serve binary was built without the web UI. Run <code>just build</code> in the lif repository and start the new binary.</p>`

// DistFS returns the embedded web UI build, rooted at dist/.
func DistFS() (fs.FS, error) {
	return fs.Sub(distFS, "dist")
}

// Built reports whether this binary embeds a web UI build.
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
// An embedded index.html without the headTag is an error, as with
// HandlerForDir: the server fails at start.
func Handler() (http.Handler, error) {
	fsys, err := DistFS()
	if err != nil {
		return nil, err
	}
	return handlerFor(fsys)
}

// HandlerForDir serves the web UI build in dir instead of the embedded one
// (lif-serve --ui-dir). A dir without index.html, or with an index.html
// without the headTag, is an error: the server refuses to start rather than
// serve a page that breaks behind a path prefix.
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
// lies (/items/<id> has one). Deeper paths are not routes, and answering them
// would let a short request ask for a long page (see withBase).
const maxRouteDepth = 8

// headTag is where withBase puts the <base href>: the literal tag that the
// index.html of the build must hold.
var headTag = []byte("<head>")

// hashedAsset matches the files that the build names after their content
// (assets/index-DyTs3iML.js): other content gets another name.
var hashedAsset = regexp.MustCompile(`^assets/.+-[A-Za-z0-9_-]{8}\.\w+$`)

// fileCaching is the Cache-Control value of the build's file p: a hashed one
// never changes, any other may with the next build. Private, because an answer
// may renew the session cookie, which a shared cache must not hand on.
func fileCaching(p string) string {
	if hashedAsset.MatchString(p) {
		return "private, max-age=31536000, immutable"
	}
	return "no-cache"
}

// notFound answers 404 and forbids to keep the answer: after an update the
// same name may exist, and a stored 404 would hide it.
func notFound(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	http.NotFound(w, r)
}

// handlerFor serves the single-page app of fsys: a file of the build under its
// own path, and index.html for every route, which the client router resolves.
//
// A proxy may mount the UI under a prefix and strip it before the request
// reaches this server (tailscale serve --set-path, nginx proxy_pass with a
// trailing slash, Caddy handle_path). The server cannot know that prefix, so
// the page may not name an asset or the app root by an absolute path: the
// assets are relative, and each request gets a <base href> that points at the
// app root from the URL it answers (see withBase).
func handlerFor(fsys fs.FS) (http.Handler, error) {
	fileServer := http.FileServer(http.FS(fsys))
	index, err := fs.ReadFile(fsys, "index.html")
	built := err == nil
	var policy string
	if built {
		if !bytes.Contains(index, headTag) {
			return nil, errors.New(`index.html has no literal "<head>" for the <base href>`)
		}
		policy = contentSecurityPolicy(index)
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(r.URL.Path, "/")

		// A build holds no hidden file; one in the folder of --ui-dir (.git,
		// .env, an editor swap file) is not for the browser.
		for _, segment := range strings.Split(p, "/") {
			if strings.HasPrefix(segment, ".") {
				notFound(w, r)
				return
			}
		}

		// Without a web UI build every route of the app answers with the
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
			w.Header().Set("Cache-Control", fileCaching(p))
			if strings.HasSuffix(p, ".webmanifest") { // not in the type table of every system
				w.Header().Set("Content-Type", "application/manifest+json")
			}
			fileServer.ServeHTTP(w, r)
			return
		}

		// Actual missing file (e.g., missing .js, .css)
		if strings.Contains(p, ".") {
			notFound(w, r)
			return
		}

		// A route of the app. The depth is that of the URL the browser holds,
		// so a %2F in a segment is no level.
		depth := strings.Count(strings.TrimPrefix(r.URL.EscapedPath(), "/"), "/")
		if depth > maxRouteDepth {
			notFound(w, r)
			return
		}
		w.Header().Set("Content-Security-Policy", policy)
		serveHTML(w, withBase(index, depth))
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

// inlineScript matches a <script> element; group 1 holds its attributes,
// group 2 its text.
var inlineScript = regexp.MustCompile(`(?is)<script([^>]*)>(.*?)</script>`)

// contentSecurityPolicy is the policy of the build whose page is index:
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

// withBase is index for a URL that has depth slashes below the app root, with
// a <base href> of "./" at the root and "../" one level down. It makes the
// relative assets of the build (Vite, base './') and the router
// (document.baseURI) point at the app root. Fragment links (href="#x") resolve
// against that base, so they name the app root, not the page; the client
// handles in-page anchors itself.
func withBase(index []byte, depth int) []byte {
	root := "./"
	if depth > 0 {
		root = strings.Repeat("../", depth)
	}
	return bytes.Replace(index, headTag, []byte(`<head><base href="`+root+`">`), 1)
}
