package commands

import (
	"bufio"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

// heldToken is the invented access token of these tests, from a token file as
// an operator would bring it.
const heldToken = "an-invented-token-of-forty-characters-00"

// startTokenServer runs lif-serve with a kept token.
func startTokenServer(t *testing.T, args ...string) *serveProcess {
	t.Helper()
	p := startServeProcess(t, append(tokenArgs(t, heldToken), args...)...)
	p.token = heldToken
	return p
}

func tokenArgs(t *testing.T, token string) []string {
	return []string{"--require-token", "--token-file", writeTokenFile(t, token+"\n", 0o600)}
}

// browser is a browser on a serve process: it keeps cookies, asks for pages
// and sends its Origin.
type browser struct {
	base   string // where the app root lies
	client *http.Client
}

func newBrowser(base string) *browser {
	jar, _ := cookiejar.New(nil) // never fails
	return &browser{base: base, client: &http.Client{
		Jar:           jar,
		Timeout:       10 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

type answer struct {
	status int
	header http.Header
	body   string
	url    *url.URL
}

// send sends a request to path below the app root, or to a whole URL. A form
// goes as one, any other method without a body.
func (b *browser) send(t *testing.T, method, path string, form url.Values) answer {
	t.Helper()
	if !strings.HasPrefix(path, "http") {
		path = b.base + path
	}
	req, err := http.NewRequest(method, path, strings.NewReader(form.Encode()))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
	req.Header.Set("User-Agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")
	if method != "GET" {
		req.Header.Set("Origin", req.URL.Scheme+"://"+req.URL.Host)
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	resp, err := b.client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	return answer{resp.StatusCode, resp.Header, string(body), req.URL}
}

// follow returns the address a redirect of a leads to.
func (a answer) follow(t *testing.T) string {
	t.Helper()
	if a.status != http.StatusSeeOther {
		t.Fatalf("%s: status %d, want 303 (%.200s)", a.url, a.status, a.body)
	}
	to, err := a.url.Parse(a.header.Get("Location"))
	if err != nil {
		t.Fatal(err)
	}
	return to.String()
}

// attr is the value of an attribute of the element of the page that holds
// mark.
func (a answer) attr(t *testing.T, mark, name string) string {
	t.Helper()
	m := regexp.MustCompile(`<[^>]*` + regexp.QuoteMeta(mark) + `[^>]*?\s` + name + `="([^"]*)"`).FindStringSubmatch(a.body)
	if m == nil {
		t.Fatalf("no %s with %s in\n%s", mark, name, a.body)
	}
	return html.UnescapeString(m[1])
}

func (a answer) isSignInPage() bool {
	return strings.Contains(a.body, "<h1>Sign in to this server</h1>")
}

func (b *browser) signIn(t *testing.T, code, name string) answer {
	t.Helper()
	return b.send(t, "POST", "/signin", url.Values{"code": {code}, "name": {name}})
}

// session is the Cookie header of the browser.
func (b *browser) session(t *testing.T) string {
	t.Helper()
	u, err := url.Parse(b.base + "/")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range b.client.Jar.Cookies(u) {
		if strings.HasPrefix(c.Name, "lif_session_") {
			return c.Name + "=" + c.Value
		}
	}
	return ""
}

// pairingCode asks for a code with the access token.
func (p *serveProcess) pairingCode(t *testing.T) string {
	t.Helper()
	status, body, _ := p.do(t, "POST", "/api/pairing-code", heldToken, "", "")
	var answer struct{ Code string }
	if err := json.Unmarshal([]byte(body), &answer); err != nil || status != http.StatusCreated || !regexp.MustCompile(`^\d{8}$`).MatchString(answer.Code) {
		t.Fatalf("POST /api/pairing-code: status %d, %s", status, body)
	}
	return answer.Code
}

// manager and phone are two signed-in browsers.
func (p *serveProcess) manager(t *testing.T, name string) *browser {
	t.Helper()
	b := newBrowser(p.url(""))
	b.signIn(t, heldToken, name).follow(t)
	return b
}

func (p *serveProcess) phone(t *testing.T, name string) *browser {
	t.Helper()
	b := newBrowser(p.url(""))
	b.signIn(t, p.pairingCode(t), name).follow(t)
	return b
}

// upgradeHeader starts a WebSocket as a page of the server does.
func (p *serveProcess) upgradeHeader() map[string]string {
	return map[string]string{"Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Origin": "http://" + p.host}
}

// rawRequest sends a request line exactly as given, without the cleaning of
// net/http, and returns the status and the body.
func (p *serveProcess) rawRequest(t *testing.T, method, target string, header map[string]string) (int, string) {
	t.Helper()
	conn, err := net.DialTimeout("tcp", p.host, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(10 * time.Second))
	fmt.Fprintf(conn, "%s %s HTTP/1.1\r\nHost: %s\r\n", method, target, p.host)
	for k, v := range header {
		fmt.Fprintf(conn, "%s: %s\r\n", k, v)
	}
	if header["Connection"] == "" {
		fmt.Fprint(conn, "Connection: close\r\n")
	}
	fmt.Fprint(conn, "\r\n")
	resp, err := http.ReadResponse(bufio.NewReader(conn), &http.Request{Method: method})
	if err != nil {
		t.Fatalf("%s %s: %v", method, target, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusSwitchingProtocols {
		return resp.StatusCode, ""
	}
	body, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(body)
}

// phoneBuild is a web UI build with the manifest and the icons.
func phoneBuild(t *testing.T) string {
	t.Helper()
	dir := writeViteBuild(t)
	if err := os.Mkdir(filepath.Join(dir, "icons"), 0o755); err != nil {
		t.Fatal(err)
	}
	for path := range publicFiles {
		if err := os.WriteFile(filepath.Join(dir, path), []byte("public "+path), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// Who reaches which path with which method and credential.
func TestServeGuard(t *testing.T) {
	p := startTokenServer(t, "--allow-remote-terminal", "--ui-dir", phoneBuild(t))
	// The opt-in for the terminal derives another token, which the log names.
	p.token = tokenLine.FindStringSubmatch(p.log)[1]
	paired := newBrowser(p.url(""))
	_, body, _ := p.do(t, "POST", "/api/pairing-code", p.token, "", "")
	paired.signIn(t, regexp.MustCompile(`\d{8}`).FindString(body), "Phone").follow(t)

	with := func(sets ...map[string]string) map[string]string {
		all := map[string]string{}
		for _, set := range sets {
			for k, v := range set {
				all[k] = v
			}
		}
		return all
	}
	none := map[string]string{}
	htmlOK := map[string]string{"Accept": "text/html,*/*"}
	ws := p.upgradeHeader()
	cookie := map[string]string{"Cookie": paired.session(t)}
	bearer := map[string]string{"Authorization": "Bearer " + p.token}
	oldCookie := map[string]string{"Cookie": fmt.Sprintf("lif_token_%d=%s", p.port, p.token)}
	query := "?token=" + p.token

	const signInPage, app, file = "Sign in to this server", "assets/app.js", "public /"
	for _, tt := range []struct {
		method, target string
		header         map[string]string
		want           int
		body           string // the answer holds this
	}{
		// Nobody: the six public paths, and nothing beside them.
		{"GET", "/signin", none, 200, signInPage},
		{"GET", "/manifest.webmanifest", none, 200, file},
		{"GET", "/icons/icon-192.png", none, 200, file},
		{"GET", "/icons/icon-512.png", none, 200, file},
		{"GET", "/icons/icon-maskable-512.png", none, 200, file},
		{"GET", "/icons/apple-touch-icon.png", none, 200, file},
		{"GET", "/", none, 401, ""},
		{"GET", "/items", none, 401, ""},
		{"GET", "/assets/app.js", none, 401, ""},
		{"GET", "/index.html", none, 401, ""},
		{"GET", "/icons/x", none, 401, ""},
		{"GET", "/icons/", none, 401, ""},
		{"GET", "/icons", none, 401, ""},
		{"GET", "/icons/../api/graphql", none, 401, ""},
		{"GET", "/icons/%2e%2e/api/graphql", none, 401, ""},
		{"GET", "/icons/%2e%2e/assets/app.js", none, 401, ""},
		{"GET", "/icons/icon-192.png/", none, 401, ""},
		{"GET", "/icons/icon-192.png/../../api/devices", none, 401, ""},
		{"GET", "//icons/icon-192.png", none, 401, ""},
		{"GET", "/icons%2ficon-192.png", none, 401, ""},
		{"GET", "/ICONS/icon-192.png", none, 401, ""},
		{"GET", "/manifest.webmanifest/", none, 401, ""},
		{"GET", "/manifest%2ewebmanifest", none, 401, ""},
		{"GET", "/signin/", none, 401, ""},
		{"GET", "/%73ignin", none, 401, ""},
		{"GET", "/signin/x", none, 401, ""},
		{"GET", "/signout", none, 401, ""},
		{"GET", "/playground/", none, 401, ""},
		{"POST", "/icons/icon-192.png", none, 401, ""},
		{"POST", "/manifest.webmanifest", none, 401, ""},
		{"PUT", "/signin", none, 401, ""},
		{"DELETE", "/signin", none, 401, ""},
		{"HEAD", "/signin", none, 401, ""},
		{"POST", "/signout", none, 401, ""},
		{"POST", "/signin/", none, 401, ""},
		{"GET", "/signin", ws, 401, ""},
		{"POST", "/signin", ws, 401, "sign-in required"},
		{"GET", "/icons/icon-192.png", ws, 401, ""},
		{"GET", "/api/graphql", ws, 401, ""},
		{"GET", "/api/terminal", ws, 401, ""},
		{"GET", "/api/graphql?query={__typename}", none, 401, ""},
		{"POST", "/api/graphql", none, 401, ""},
		{"GET", "/api/devices", none, 401, ""},
		{"DELETE", "/api/devices/x", none, 401, ""},
		{"POST", "/api/pairing-code", none, 401, ""},
		{"GET", "/api/pairing-code", none, 401, ""},
		{"DELETE", "/api/pairing-code", none, 401, ""},
		{"OPTIONS", "/api/graphql", none, 401, ""},
		// A person in a browser gets the sign-in page in place of a page, not of
		// an API answer.
		{"GET", "/", htmlOK, 200, signInPage},
		{"GET", "/items/abc", htmlOK, 200, signInPage},
		{"GET", "/signin/", htmlOK, 200, signInPage},
		{"GET", "/api/devices", htmlOK, 401, ""},
		{"GET", "/api/graphql?query={__typename}", htmlOK, 401, ""},
		{"POST", "/items", htmlOK, 401, ""},
		{"GET", strings.Repeat("/a", 50), htmlOK, 401, ""},
		// The token in the address signs in on a page only.
		{"GET", "/items" + query, htmlOK, 303, ""},
		{"GET", "/items" + query, none, 401, "Authorization: Bearer"},
		{"GET", "/items" + query, map[string]string{"Accept": "*/*"}, 401, "Authorization: Bearer"},
		{"GET", "/items" + query, ws, 401, ""},
		{"HEAD", "/items" + query, none, 401, ""},
		{"POST", "/items" + query, none, 401, ""},
		{"GET", "/api/devices" + query, none, 401, ""},
		{"GET", "/api/graphql" + query + "&query={__typename}", none, 401, ""},
		{"POST", "/api/graphql" + query, none, 401, ""},
		{"POST", "/api/pairing-code" + query, none, 401, ""},
		{"GET", "/api/graphql" + query, ws, 401, ""},
		{"GET", "/api/terminal" + query, ws, 401, ""},
		{"GET", "/items?token=wrong", none, 401, ""},
		// The cookie of an old version holds the token itself.
		{"GET", "/items", oldCookie, 401, ""},
		{"GET", "/api/devices", oldCookie, 401, ""},
		// A paired device: everything but managing devices.
		{"GET", "/items", cookie, 200, app},
		{"GET", "/items", with(cookie, htmlOK), 200, app},
		{"GET", "/signin", cookie, 303, ""},
		{"GET", "/api/graphql?query={__typename}", cookie, 200, "Query"},
		{"GET", "/api/graphql", with(cookie, ws), 101, ""},
		{"GET", "/api/terminal", with(cookie, ws), 101, ""},
		{"GET", "/api/devices", cookie, 200, "Phone"},
		{"DELETE", "/api/devices/0123456789abcdef", cookie, 403, ""},
		{"POST", "/api/pairing-code", cookie, 403, ""},
		{"GET", "/api/pairing-code", cookie, 403, ""},
		{"DELETE", "/api/pairing-code", cookie, 403, ""},
		// The access token in the header: a manager, on every path.
		{"GET", "/items", bearer, 200, app},
		{"GET", "/api/graphql", with(bearer, ws), 101, ""},
		{"GET", "/api/terminal", with(bearer, ws), 101, ""},
		{"GET", "/api/devices", bearer, 200, "Phone"},
		{"DELETE", "/api/devices/0123456789abcdef", bearer, 404, ""},
		{"POST", "/api/pairing-code", bearer, 201, "code"},
		{"GET", "/api/pairing-code", bearer, 200, "waiting"},
		{"DELETE", "/api/pairing-code", bearer, 204, ""},
	} {
		target := strings.ReplaceAll(strings.ReplaceAll(tt.target, "{", "%7B"), "}", "%7D")
		status, body := p.rawRequest(t, tt.method, target, tt.header)
		if status != tt.want || !strings.Contains(body, tt.body) {
			t.Errorf("%s %s %v: status %d, want %d with %q; body %.120q", tt.method, tt.target, tt.header, status, tt.want, tt.body, body)
		}
	}
}

// Everything that changes something is refused for a page of a foreign origin,
// signed in or not. A script sends no Origin.
func TestServeForeignOrigin(t *testing.T) {
	p := startTokenServer(t)
	manager := map[string]string{"Cookie": p.manager(t, "Mac").session(t), "Accept": "text/html"}
	for _, tt := range [][2]string{
		{"POST", "/signin"}, {"POST", "/signout"}, {"DELETE", "/api/devices/x"}, {"POST", "/api/pairing-code"}, {"DELETE", "/api/pairing-code"},
	} {
		for _, origin := range []string{"http://evil.example", "null", fmt.Sprintf("http://127.0.0.1:%d", p.port+1)} {
			for _, header := range []map[string]string{{"Accept": "text/html"}, manager} {
				header["Origin"] = origin
				status, body := p.rawRequest(t, tt[0], tt[1], header)
				if status != http.StatusForbidden {
					t.Errorf("%s %s from %s: status %d, want 403", tt[0], tt[1], origin, status)
				}
				if tt[1] == "/signin" && !strings.Contains(body, "This address is not set up for lif. Start lif-serve with --public-url and this address.") {
					t.Errorf("the sign-in from %s: %.300s, want the page that names the fix", origin, body)
				}
			}
		}
	}
}

// A person opens a page, gets the sign-in page in its place, signs in with a
// code and lands on that page, behind a proxy that strips a prefix. The cookie
// is for that prefix alone.
func TestServeSignInLeadsToThePageAskedFor(t *testing.T) {
	var target *httputil.ReverseProxy
	proxy := httptest.NewServer(http.StripPrefix("/lif", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { target.ServeHTTP(w, r) })))
	defer proxy.Close()
	p := startTokenServer(t, "--public-url", proxy.URL+"/lif", "--ui-dir", phoneBuild(t))
	upstream, _ := url.Parse(p.url("")) // its own address
	target = &httputil.ReverseProxy{Rewrite: func(r *httputil.ProxyRequest) {
		r.SetURL(upstream)
		r.Out.Host = r.In.Host
	}}

	for _, path := range []string{"/items/abc?tag=a%26b&view=x+y", "/", "/a%20b/c", "/items?token=wrong&x=1"} {
		b := newBrowser(proxy.URL + "/lif")
		page := b.send(t, "GET", path, nil)
		if page.status != 200 || !page.isSignInPage() {
			t.Fatalf("GET %s: status %d, want the sign-in page", path, page.status)
		}
		root, err := page.url.Parse(page.attr(t, "base", "href"))
		if err != nil {
			t.Fatal(err)
		}
		action, _ := root.Parse(page.attr(t, "form", "action"))
		if want := proxy.URL + "/lif/signin"; action.String() != want {
			t.Fatalf("GET %s: the form goes to %s, want %s", path, action, want)
		}
		done := b.send(t, "POST", action.String(), url.Values{"code": {p.pairingCode(t)}, "name": {""}, "next": {page.attr(t, `name="next"`, "value")}})
		want := proxy.URL + "/lif" + strings.Replace(path, "token=wrong&", "", 1)
		if got := done.follow(t); got != want {
			t.Errorf("after the sign-in: %s, want %s", got, want)
		}
		cookie := done.header.Get("Set-Cookie")
		if !strings.Contains(cookie, "; Path=/lif;") || !strings.Contains(cookie, "Max-Age=2592000") || !strings.Contains(cookie, "HttpOnly") || !strings.Contains(cookie, "SameSite=Lax") || done.header.Get("Cache-Control") != "no-store" {
			t.Errorf("Set-Cookie %q, want the path of the public URL and 30 days", cookie)
		}
		if again := b.send(t, "GET", path, nil); again.isSignInPage() || !strings.Contains(again.body, "assets/app.js") {
			t.Errorf("GET %s signed in: %.200s, want the app", path, again.body)
		}
	}
}

// With a path in --public-url the server still works under the address of its
// listener: the cookie is for the address the browser used, and one it may not
// keep there is checked before the page goes on.
func TestServeSignInUnderTheListenerAddress(t *testing.T) {
	p := startTokenServer(t, "--public-url", "https://box.example/lif", "--ui-dir", phoneBuild(t))
	for name, first := range map[string]answer{
		"link": newBrowser(p.url("")).send(t, "GET", "/items/abc?x=1&token="+heldToken, nil),
		"form": newBrowser(p.url("")).send(t, "POST", "/signin", url.Values{"code": {heldToken}, "next": {"/items/abc?x=1"}}),
	} {
		cookie := first.header.Get("Set-Cookie")
		if !strings.Contains(cookie, "; Path=/;") || !strings.Contains(cookie, "; Secure") {
			t.Errorf("%s: Set-Cookie %q, want Path=/ and Secure", name, cookie)
		}
		to := first.follow(t)
		page := newBrowser(p.url("")).send(t, "GET", to, nil) // the cookie was not kept, as in WebKit
		if page.status != 200 || !page.isSignInPage() || !strings.Contains(page.body, "did not keep the sign-in at this address. Open lif at https://box.example/lif/ instead.") {
			t.Errorf("%s: without the cookie %s answers %d\n%s", name, to, page.status, page.body)
		}
		// Chromium keeps the cookie on a loopback address.
		status, _ := p.rawRequest(t, "GET", strings.TrimPrefix(to, p.url("")), map[string]string{"Cookie": strings.SplitN(cookie, ";", 2)[0], "Accept": "text/html"})
		if status != 303 {
			t.Errorf("%s: with the cookie %s answers %d, want 303", name, to, status)
		}
		if got := nextPage(page.attr(t, `name="next"`, "value")); got != "./items/abc?x=1" {
			t.Errorf("%s: goes on to %s", name, got)
		}
	}
}

// Under the public address the form names the public path in full, also when a
// proxy passes on the address without its last slash.
func TestServeSignInFormStaysUnderThePublicPath(t *testing.T) {
	p := startTokenServer(t, "--public-url", "https://Box.example/lif/")
	for _, path := range []string{"/", "/items/abc"} {
		status, body := p.rawPublic(t, "box.example", path)
		if status != 200 || !strings.Contains(body, `<base href="/lif/">`) || !strings.Contains(body, `action="signin"`) {
			t.Errorf("GET %s: status %d\n%s", path, status, body)
		}
	}
	if _, body := p.rawPublic(t, p.host, "/items/abc"); !strings.Contains(body, `<base href="../">`) {
		t.Errorf("under the listener address:\n%s", body)
	}
}

// rawPublic opens a page under the given Host.
func (p *serveProcess) rawPublic(t *testing.T, host, path string) (int, string) {
	t.Helper()
	req, err := http.NewRequest("GET", p.url(path), nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Host = host
	req.Header.Set("Accept", "text/html")
	status, body, _ := send(t, req)
	return status, body
}

// Without a home folder, or with one it cannot write to, the server starts and
// signs in; the list then lives in memory, and the log says so once.
func TestServeWithoutAWritableHome(t *testing.T) {
	if runtime.GOOS == "windows" || os.Getuid() == 0 {
		t.Skip("needs a folder this user cannot write to")
	}
	readOnly := t.TempDir()
	if err := os.Chmod(readOnly, 0o500); err != nil {
		t.Fatal(err)
	}
	base := startServeProcess(t) // for its project
	if err := os.WriteFile(filepath.Join(base.project, ".lif.yml"), []byte("agent:\n  enabled: false\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	// The home of an earlier run on a file system that is read-only now.
	used := startTokenServer(t)
	used.stop()
	runs := map[string]*serveProcess{"none": {project: base.project}, "read-only": {project: base.project, home: readOnly}, "read-only, used before": used}
	if err := os.WriteFile(filepath.Join(used.project, ".lif.yml"), []byte("agent:\n  enabled: false\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	lock := used.deviceFile(t) + ".lock"
	for path, mode := range map[string]os.FileMode{lock: 0o400, filepath.Dir(lock): 0o500} {
		if err := os.Chmod(path, mode); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { _ = os.Chmod(filepath.Dir(lock), 0o700) })
	for name, run := range runs {
		p := runServeProcess(t, run.project, run.home, tokenArgs(t, heldToken)...)
		if n := strings.Count(p.log, "the device list stays in memory, so every device signs in again after a restart"); n != 1 {
			t.Errorf("home %s: %d warnings, want 1:\n%s", name, n, p.log)
		}
		if list := p.manager(t, "Mac").devices(t); list.Persistent || len(list.Devices) != 1 {
			t.Errorf("home %s: list %+v, want one device that is not kept", name, list)
		}
	}
}

func TestNextPageStaysOnThisServer(t *testing.T) {
	for next, want := range map[string]string{
		"/items/abc?x=1&y=a%20b": "./items/abc?x=1&y=a%20b",
		"/a%2Fb":                 "./a%2Fb",
		"/javascript:alert(1)":   "./javascript:alert(1)",
		"/items#x":               "./items",
		"/?token=secret":         "./",
		"/a?x=1&token=secret":    "./a?x=1",

		"":                              "./",
		"items":                         "./",
		"//evil.example/x":              "./",
		"///evil.example":               "./",
		"/x//evil.example":              "./",
		"https://evil.example/":         "./",
		"javascript:alert(1)":           "./",
		"http:/x":                       "./",
		`/\evil.example`:                "./",
		`\\evil.example`:                "./",
		"/%5cevil.example":              "./",
		"/%2F%2Fevil.example":           "./",
		"/%2fevil.example":              "./",
		"/../other":                     "./",
		"/a/../../other":                "./",
		"/%2e%2e/other":                 "./",
		"/a/%2E./other":                 "./",
		"/a%2f..%2f..%2fother":          "./",
		"/.":                            "./",
		"/\t/evil.example":              "./",
		"/a\r\nSet-Cookie: x=y":         "./",
		"/a%zz":                         "./",
		"/" + strings.Repeat("a", 3000): "./",
	} {
		if got := nextPage(next); got != want {
			t.Errorf("nextPage(%.60q) = %q, want %q", next, got, want)
		}
	}
}

func TestSignInPageStates(t *testing.T) {
	p := startTokenServer(t)
	b := newBrowser(p.url(""))

	const (
		wrongCode  = "This code does not work. Codes work once and for five minutes."
		tooMany    = "Too many wrong tries. Get a new code on your computer."
		wrongToken = "This access token is not right."
	)
	refused := func(code, want string) {
		t.Helper()
		a := b.signIn(t, code, "My phone")
		if a.status != 401 || !strings.Contains(a.body, want) || b.session(t) != "" {
			t.Errorf("code %q: status %d, cookie %q, want 401 and %q in\n%s", code, a.status, b.session(t), want, a.body)
		}
		if a.attr(t, `id="name"`, "value") != "My phone" || a.attr(t, `id="code"`, "value") != "" {
			t.Errorf("code %q: the name was lost, or the code kept:\n%s", code, a.body)
		}
	}

	// With no code waiting the answers are those of a wrong one.
	refused("12345678", wrongCode)
	refused("", wrongCode)
	refused("not-the-token", wrongToken)
	if a := b.signIn(t, "1234 5678", ""); !strings.Contains(a.body, wrongCode) || a.attr(t, `id="name"`, "value") != "iPhone" {
		t.Errorf("without a name: %s, want the kind of the device", a.body)
	}

	code := p.pairingCode(t)
	guess := fmt.Sprintf("%08d", (atoi(code)+1)%100_000_000)
	refused("not-the-token", wrongToken) // no guess of the code
	for range 4 {
		refused(guess, wrongCode)
	}
	refused(guess, tooMany)
	refused(code, tooMany)

	// Opening the link does not use the code, spaces do not matter, and it
	// works once.
	code = p.pairingCode(t)
	for range 3 {
		a := b.send(t, "GET", "/signin?code="+code, nil)
		if a.status != 200 || a.attr(t, `id="code"`, "value") != code[:4]+" "+code[4:] {
			t.Fatalf("the link of the QR code: status %d\n%s", a.status, a.body)
		}
	}
	if a := b.send(t, "POST", "/signin?code="+code, nil); a.status != 401 {
		t.Errorf("a code in the address of the form: status %d, want 401", a.status)
	}
	if to := b.signIn(t, " "+code[:4]+" "+code[4:]+" ", "My phone").follow(t); to != p.url("/") {
		t.Errorf("after the sign-in: %s, want %s", to, p.url("/"))
	}
	if to := b.send(t, "GET", "/signin", nil).follow(t); to != p.url("/") {
		t.Errorf("/signin when signed in leads to %s", to)
	}
	b = newBrowser(p.url(""))
	refused(code, wrongCode)

	// A new code ends the one before.
	code, _ = p.pairingCode(t), p.pairingCode(t)
	refused(code, wrongCode)

	if a := b.signIn(t, strings.Repeat("1", 5000), ""); a.status != http.StatusRequestEntityTooLarge {
		t.Errorf("a form over 4 KB: status %d, want 413", a.status)
	}
}

func atoi(s string) (n int) {
	fmt.Sscanf(s, "%d", &n)
	return n
}

// The page shows what anyone may send, as text only, and has headers of its
// own.
func TestSignInPageEscapesAndSetsItsHeaders(t *testing.T) {
	p := startTokenServer(t)
	b := newBrowser(p.url(""))
	const attack = `"><script>alert(1)</script><img src=x onerror='alert(1)'>`
	for _, a := range []answer{
		b.send(t, "POST", "/signin", url.Values{"code": {"1"}, "name": {attack}, "next": {"/x?a=" + attack}}),
		b.send(t, "GET", "/signin?code="+url.QueryEscape(attack), nil),
		b.send(t, "GET", "/items/"+url.PathEscape(attack)+"?q="+url.QueryEscape(attack), nil),
	} {
		if !a.isSignInPage() || strings.Contains(a.body, "<script") || strings.Contains(a.body, "<img") {
			t.Errorf("%s: markup got into the page:\n%s", a.url, a.body)
		}
		csp := a.header.Get("Content-Security-Policy")
		if !strings.Contains(csp, "default-src 'none'") || strings.Contains(csp, "script-src") || !strings.Contains(csp, "frame-ancestors 'none'") {
			t.Errorf("policy %q, want one without scripts and frames", csp)
		}
		if a.header.Get("Referrer-Policy") != "same-origin" || a.header.Get("Cache-Control") != "no-store" {
			t.Errorf("headers %v, want Referrer-Policy: same-origin and Cache-Control: no-store", a.header)
		}
	}
}

// The app asks with a fixed word in the query for the line about the kept text;
// it stays over a refused code, and nothing else brings it.
func TestSignInPageTellsOfKeptText(t *testing.T) {
	p := startTokenServer(t)
	b := newBrowser(p.url(""))
	const line = "Unsaved text in this tab comes back after you sign in."
	for _, tt := range []struct {
		name string
		a    answer
		want bool
	}{
		{"asked for", b.send(t, "GET", "/items?q=a&text-kept", nil), true},
		{"over a refused code", b.send(t, "POST", "/signin", url.Values{"code": {"1"}, "next": {"/items?q=a&text-kept"}}), true},
		{"not asked for", b.send(t, "GET", "/items?q=text-kept", nil), false},
	} {
		if !tt.a.isSignInPage() || strings.Contains(tt.a.body, line) != tt.want {
			t.Errorf("%s: line shown = %v, want %v:\n%s", tt.name, !tt.want, tt.want, tt.a.body)
		}
	}
}

// A field that takes the focus by itself opens the keyboard of a phone over
// the button.
func TestSignInPageFocusesNothingOnAPhone(t *testing.T) {
	p := startTokenServer(t)
	for agent, focuses := range map[string]bool{
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15":            true,
		"Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) Mobile/15E148":       false,
		"Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0 Mobile Safari/537.36": false,
	} {
		_, body := p.rawRequest(t, "GET", "/signin", map[string]string{"User-Agent": agent})
		if !strings.Contains(body, "Sign in to this server") || strings.Contains(body, " autofocus") != focuses {
			t.Errorf("%s: autofocus = %v, want %v", agent, !focuses, focuses)
		}
	}
}

func TestDeviceName(t *testing.T) {
	const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"
	for _, tt := range [][3]string{
		{"  Erik's \n iPhone ", iPhone, "Erik's iPhone"},
		{"", iPhone, "iPhone"},
		{"\x00\u202e\ufeff", "Mozilla/5.0 (Macintosh; Intel)", "Mac"},
		{"a\u202eb\x1b[31m\xff", "", "ab[31m"},
		{strings.Repeat("ü", 80), "", strings.Repeat("ü", 60)},
		{"", "curl/8", "Browser"},
	} {
		if got := deviceName(tt[0], tt[1]); got != tt[2] {
			t.Errorf("deviceName(%q, %q) = %q, want %q", tt[0], tt[1], got, tt[2])
		}
	}
}

// The printed address makes the browser a manager once. Opened again it adds
// no second device, a phone that opens it becomes a manager in place of its
// old session, and the token stays out of the address either way.
func TestServeSignInByLink(t *testing.T) {
	p := startTokenServer(t)
	devices := func() int {
		_, body, _ := p.do(t, "GET", "/api/devices", heldToken, "", "")
		return strings.Count(body, `"id"`)
	}
	b := newBrowser(p.url(""))
	for range 2 {
		if to := b.send(t, "GET", "/items?x=1&token="+heldToken, nil).follow(t); to != p.url("/items?x=1") {
			t.Errorf("the printed address leads to %s", to)
		}
		if got := devices(); got != 1 {
			t.Errorf("%d devices, want 1", got)
		}
	}
	phone := p.phone(t, "Phone")
	old := phone.session(t)
	phone.send(t, "GET", "/?token="+heldToken, nil).follow(t)
	if got := devices(); got != 2 {
		t.Errorf("%d devices after the phone became a manager, want 2", got)
	}
	if status, _ := p.rawRequest(t, "GET", "/api/devices", map[string]string{"Cookie": old}); status != 401 {
		t.Errorf("the old session of the phone: status %d, want 401", status)
	}
	if a := phone.send(t, "POST", "/api/pairing-code", nil); a.status != http.StatusCreated {
		t.Errorf("the phone asks for a code: status %d, want 201", a.status)
	}
}

// Pages and sockets set the cookie again for the full time; answers of the API
// do not.
func TestServeRenewsTheCookie(t *testing.T) {
	p := startTokenServer(t, "--allow-remote-terminal")
	p.token = tokenLine.FindStringSubmatch(p.log)[1]
	b := newBrowser(p.url(""))
	b.signIn(t, p.token, "Mac").follow(t)
	session := b.session(t)
	renewed := func(where string, h http.Header) {
		t.Helper()
		if got := h.Get("Set-Cookie"); !strings.HasPrefix(got, session+"; Path=/; Max-Age=2592000;") {
			t.Errorf("%s: Set-Cookie %q, want the same session for 30 days", where, got)
		}
	}
	renewed("page", b.send(t, "GET", "/items", nil).header)
	for _, path := range []string{"/api/graphql", "/api/terminal"} {
		conn, resp, err := p.dialSession(t, path, session)
		if err != nil {
			t.Fatal(err)
		}
		conn.CloseNow()
		renewed(path, resp.Header)
	}
	if got := b.send(t, "GET", "/api/devices", nil).header.Get("Set-Cookie"); got != "" {
		t.Errorf("an API answer sets the cookie %q", got)
	}
}

// dialSession opens a WebSocket with the cookie of a browser.
func (p *serveProcess) dialSession(t *testing.T, path, session string) (*coderws.Conn, *http.Response, error) {
	t.Helper()
	header := http.Header{"Origin": {"http://" + p.host}, "Cookie": {session}}
	return coderws.Dial(t.Context(), "ws://"+p.host+path, &coderws.DialOptions{HTTPHeader: header, Subprotocols: []string{"graphql-transport-ws"}})
}

// deviceFile is the one device file under the home of the process.
func (p *serveProcess) deviceFile(t *testing.T) string {
	t.Helper()
	files, _ := filepath.Glob(filepath.Join(p.home, ".lif", "devices", "*.json"))
	if len(files) != 1 || !regexp.MustCompile(`^[0-9a-f]{16}\.json$`).MatchString(filepath.Base(files[0])) {
		t.Fatalf("device files %v, want one", files)
	}
	return files[0]
}

// A session survives a restart and another port while the token stays, and
// ends with a new token, a remote flag, 30 days without use, and the file.
func TestServeSessionsAcrossRestarts(t *testing.T) {
	keep := tokenArgs(t, heldToken)
	p := startServeProcess(t, keep...)
	phone := p.phone(t, "Phone")
	session := phone.session(t)
	status := func(p *serveProcess) int {
		t.Helper()
		status, _ := p.rawRequest(t, "GET", "/api/devices", map[string]string{"Cookie": session})
		return status
	}

	if file := p.deviceFile(t); strings.HasPrefix(file, p.project) {
		t.Errorf("the device file %s lies in the project", file)
	} else if data, err := os.ReadFile(file); err != nil {
		t.Error(err)
	} else if _, secret, _ := strings.Cut(session, "."); strings.Contains(string(data), secret) || strings.Contains(string(data), heldToken) {
		t.Errorf("the device file holds a secret:\n%s", data)
	}

	port := p.port
	p = p.restart(t, keep...)
	if p.port == port {
		t.Fatal("the restart took the same port, so the test shows nothing")
	}
	if got := status(p); got != 200 {
		t.Errorf("after a restart on another port: status %d, want 200", got)
	}
	p = p.restart(t, tokenArgs(t, strings.Repeat("n", 40))...)
	if got := status(p); got != 401 {
		t.Errorf("with a new token: status %d, want 401", got)
	}
	p = p.restart(t, append(keep, "--allow-remote-terminal")...)
	if got := status(p); got != 401 {
		t.Errorf("with --allow-remote-terminal added: status %d, want 401", got)
	}
	p = p.restart(t, append(keep, "--allow-remote-agent")...)
	if got := status(p); got != 401 {
		t.Errorf("with --allow-remote-agent added: status %d, want 401", got)
	}
	p = p.restart(t, keep...)
	if got := status(p); got != 401 {
		t.Errorf("without the flags again: status %d, want 401 for good", got)
	}
	session = p.phone(t, "Phone").session(t)

	// The clock of the process cannot be moved, the last use in the file can.
	lastUse := func(ago time.Duration) {
		t.Helper()
		file := p.deviceFile(t)
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		at := time.Now().Add(-ago).UTC().Format(time.RFC3339)
		data = regexp.MustCompile(`"lastUsed": "[^"]*"`).ReplaceAll(data, []byte(`"lastUsed": "`+at+`"`))
		if err := os.WriteFile(file, data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	p.stop()
	lastUse(29 * 24 * time.Hour)
	p = p.restart(t, keep...)
	if got := status(p); got != 200 {
		t.Errorf("29 days after the last use: status %d, want 200", got)
	}
	p.stop()
	lastUse(30*24*time.Hour + time.Minute)
	p = p.restart(t, keep...)
	if got := status(p); got != 401 {
		t.Errorf("30 days after the last use: status %d, want 401", got)
	}

	session = p.phone(t, "Phone").session(t)
	if got := status(p); got != 200 {
		t.Fatalf("a new session: status %d, want 200", got)
	}
	if err := os.Remove(p.deviceFile(t)); err != nil {
		t.Fatal(err)
	}
	if got := status(p); got != 401 {
		t.Errorf("after deleting the device file: status %d, want 401", got)
	}
}

// Two servers on one store share the device list: a sign-in at one counts at
// the other, and so does a removal.
func TestTwoServersShareTheDevices(t *testing.T) {
	keep := tokenArgs(t, heldToken)
	a := startServeProcess(t, keep...)
	b := runServeProcess(t, a.project, a.home, keep...)
	done := make(chan string, 20)
	for i := range cap(done) {
		p := []*serveProcess{a, b}[i%2]
		go func() {
			browser := newBrowser(p.url(""))
			browser.signIn(t, heldToken, fmt.Sprintf("Browser %d", i))
			done <- browser.session(t)
		}()
	}
	var sessions []string
	for range cap(done) {
		sessions = append(sessions, <-done)
	}
	check := func(want int) {
		t.Helper()
		for _, session := range sessions {
			for name, p := range map[string]*serveProcess{"a": a, "b": b} {
				if status, _ := p.rawRequest(t, "GET", "/api/devices", map[string]string{"Cookie": session}); status != want {
					t.Errorf("server %s: status %d, want %d", name, status, want)
				}
			}
		}
	}
	check(200)
	for i, session := range sessions {
		p := []*serveProcess{a, b}[i%2]
		_, value, _ := strings.Cut(session, "=")
		id, _, _ := strings.Cut(value, ".")
		if status, body, _ := p.do(t, "DELETE", "/api/devices/"+id, heldToken, "", ""); status != 204 {
			t.Errorf("DELETE: status %d %s, want 204", status, body)
		}
	}
	check(401)
}

// The preflight of a listed origin is answered without a token and allows the
// Authorization header; the request itself needs the token.
func TestServePreflight(t *testing.T) {
	const listed = "http://notes.example"
	p := startTokenServer(t, "--cors-origin", listed)
	preflight := func(origin string) (int, http.Header) {
		t.Helper()
		req, err := http.NewRequest("OPTIONS", p.url("/api/graphql"), nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Origin", origin)
		req.Header.Set("Access-Control-Request-Method", "POST")
		req.Header.Set("Access-Control-Request-Headers", "authorization,content-type")
		status, _, header := send(t, req)
		return status, header
	}

	status, header := preflight(listed)
	if status != 204 || header.Get("Access-Control-Allow-Origin") != listed || !strings.Contains(header.Get("Access-Control-Allow-Headers"), "Authorization") ||
		!strings.Contains(header.Get("Access-Control-Allow-Methods"), "POST") || header.Get("Access-Control-Allow-Credentials") != "" {
		t.Errorf("preflight of a listed origin: status %d, headers %v", status, header)
	}
	for _, origin := range []string{"http://evil.example", "null", listed + ".evil.example", listed + ":81"} {
		if status, header := preflight(origin); status != 403 || header.Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("preflight of %s: status %d, headers %v; want 403 without CORS headers", origin, status, header)
		}
	}

	const query = `{"query":"{ __typename }"}`
	if status, _, header := p.do(t, "POST", "/api/graphql", heldToken, listed, query); status != 200 || header.Get("Access-Control-Allow-Origin") != listed {
		t.Errorf("the request with the token: status %d, headers %v", status, header)
	}
	if status, _, _ := p.do(t, "POST", "/api/graphql", "", listed, query); status != 401 {
		t.Errorf("the request without the token: status %d, want 401", status)
	}
	if status, _, _ := p.do(t, "POST", "/api/graphql", heldToken, "http://evil.example", query); status != 403 {
		t.Errorf("the request of another origin: status %d, want 403", status)
	}
}

// A browser may hold a session for each of two addresses of one host. Signing
// out ends both.
func TestServeSignOutEndsEverySession(t *testing.T) {
	p := startTokenServer(t)
	one, two := p.phone(t, "One").session(t), p.phone(t, "Two").session(t)
	both := map[string]string{"Cookie": one + "; " + two, "Origin": "http://" + p.host}
	if status, _ := p.rawRequest(t, "POST", "/signout", both); status != 303 {
		t.Fatalf("sign-out: status %d", status)
	}
	if status, _ := p.rawRequest(t, "GET", "/api/devices", both); status != 401 {
		t.Errorf("after the sign-out: status %d, want 401", status)
	}
}

// Signing out ends the session of that browser and deletes its cookie.
func TestServeSignOut(t *testing.T) {
	p := startTokenServer(t)
	phone, mac := p.phone(t, "Phone"), p.manager(t, "Mac")
	session := phone.session(t)
	if to := phone.send(t, "POST", "/signout", nil).follow(t); to != p.url("/") || phone.session(t) != "" {
		t.Errorf("sign-out leads to %s and leaves the cookie %q", to, phone.session(t))
	}
	if status, _ := p.rawRequest(t, "GET", "/api/devices", map[string]string{"Cookie": session}); status != 401 {
		t.Errorf("the session after the sign-out: status %d, want 401", status)
	}
	if a := mac.send(t, "GET", "/api/devices", nil); a.status != 200 || strings.Contains(a.body, "Phone") {
		t.Errorf("the other browser: status %d, %s; want the list without the phone", a.status, a.body)
	}
}

// A server without a token has nothing to sign in to.
func TestServeWithoutATokenHasNoSignIn(t *testing.T) {
	p := startServeProcess(t)
	b := newBrowser(p.url(""))
	for _, tt := range [][2]string{{"GET", "/signin?code=12345678"}, {"POST", "/signin"}, {"POST", "/signout"}} {
		if a := b.send(t, tt[0], tt[1], nil); a.follow(t) != p.url("/") || a.header.Get("Set-Cookie") != "" {
			t.Errorf("%s %s: %v, want a redirect to the start page without a cookie", tt[0], tt[1], a.header)
		}
	}
	if status, body, _ := p.do(t, "GET", "/api/devices", "", "", ""); status != 200 || body != `{"access":"open","canManage":false,"persistent":false,"devices":[]}` {
		t.Errorf("GET /api/devices: status %d, %s", status, body)
	}
	if status, _, _ := p.do(t, "POST", "/api/pairing-code", "", "", ""); status != 403 {
		t.Errorf("POST /api/pairing-code: status %d, want 403", status)
	}
	if files, _ := filepath.Glob(filepath.Join(p.home, ".lif", "devices", "*")); len(files) != 0 {
		t.Errorf("device files on a server without devices: %v", files)
	}
}

// No secret of a sign-in reaches the log: not the kept token, not the code,
// not the secret of the cookie, whatever goes wrong.
func TestServeLogsNoSecret(t *testing.T) {
	p := startTokenServer(t)
	b := newBrowser(p.url(""))
	b.send(t, "GET", "/?token="+heldToken, nil)
	b.send(t, "GET", "/api/devices?token="+heldToken, nil)
	code := p.pairingCode(t)
	newBrowser(p.url("")).send(t, "GET", "/signin?code="+code, nil)
	phone := newBrowser(p.url(""))
	phone.signIn(t, code, "Phone")
	phone.signIn(t, "wrong-"+heldToken, "Phone")
	if err := os.WriteFile(p.deviceFile(t), []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if a := b.signIn(t, heldToken, "Mac"); a.status != 500 || strings.Contains(a.body, p.home) || !strings.Contains(a.body, "could not be saved") {
		t.Errorf("a sign-in that cannot be saved: status %d\n%s", a.status, a.body)
	}
	p.do(t, "GET", "/log-marker", heldToken, "", "")
	printed := p.waitForLog(t, `"/log-marker"`)
	_, secret, _ := strings.Cut(phone.session(t), ".")
	for name, text := range map[string]string{"token": heldToken, "code": code, "secret": secret} {
		if text == "" || strings.Contains(printed, text) {
			t.Errorf("the log holds the %s:\n%s", name, printed)
		}
	}
	if !strings.Contains(printed, "sign-in failed") {
		t.Errorf("the log does not name the failed sign-in:\n%s", printed)
	}
}

func TestPanicLogsNoHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(recoverPanic)
	router.GET("/x", func(*gin.Context) { panic(http.ErrAbortHandler) })
	var out strings.Builder
	log.SetOutput(&out)
	defer log.SetOutput(os.Stderr)
	req := httptest.NewRequest("GET", "/x?token=the-token", nil)
	req.Header.Set("Cookie", "lif_session_x=the-secret")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != 500 || !strings.Contains(out.String(), `panic in GET "/x"`) || strings.Contains(out.String(), "the-secret") || strings.Contains(out.String(), "the-token") {
		t.Errorf("status %d, log:\n%s", rec.Code, out.String())
	}
}

// A device file other users can read stops the start.
func TestServeRefusesAnOpenDeviceFile(t *testing.T) {
	home, store := t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)
	opts := serveOptions{requireToken: true, envToken: heldToken, storeRoot: store}
	a := mustAccessOpts(t, "127.0.0.1", opts)
	if _, _, err := a.signIn.devices.SignIn("Phone", false); err != nil {
		t.Fatal(err)
	}
	file := (&serveProcess{home: home}).deviceFile(t)
	if err := os.Chmod(file, 0o644); err != nil {
		t.Fatal(err)
	}
	if info, _ := os.Stat(file); info.Mode().Perm() != 0o644 {
		t.Skip("no file modes here")
	}
	if _, err := newServeAccess(tcpAddr("127.0.0.1", 8080), opts); err == nil || !strings.Contains(err.Error(), "chmod 600 "+file) {
		t.Errorf("newServeAccess = %v, want an error that names the fix", err)
	}
}
