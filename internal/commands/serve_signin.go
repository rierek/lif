package commands

import (
	"crypto/subtle"
	_ "embed"
	"errors"
	"fmt"
	"html/template"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"unicode"

	"github.com/gin-gonic/gin"

	"github.com/rierek/lif/internal/devices"
)

const signInPath = "/signin"

// publicFiles are the files of the web UI that answer without a sign-in: a
// phone asks for the manifest and the icons without its cookie when it puts
// lif on the home screen.
var publicFiles = map[string]bool{
	"/manifest.webmanifest":        true,
	"/icons/icon-192.png":          true,
	"/icons/icon-512.png":          true,
	"/icons/icon-maskable-512.png": true,
	"/icons/apple-touch-icon.png":  true,
}

// signIn decides who may use a server that asks for a token. Scripts send the
// access token in the Authorization header. A browser gets a session of its
// own, which one device can lose without the others: for the access token as a
// manager, or for a pairing code. Its cookie never holds the token.
type signIn struct {
	token   string
	devices *devices.Store
	pairing *devices.Pairing

	cookie    string // name of the session cookie
	oldCookie string // the cookie that held the access token up to 0.22
	path      string // Path of the cookie
	secure    bool
}

// newSignIn opens the device list of the store at storeRoot. With a token the
// operator brought, sign-ins survive a restart; a random token would end them
// anyway, and the list stays in memory.
func newSignIn(a serveAccess, storeRoot string) (*signIn, error) {
	var file string
	if a.tokenSource != "" && storeRoot != "" {
		var err error
		if file, err = devices.File(storeRoot); err != nil {
			return nil, err
		}
	}
	list, err := devices.Open(file, storeRoot, a.token)
	if err != nil {
		return nil, err
	}
	return &signIn{
		token:   a.token,
		devices: list,
		pairing: devices.NewPairing(list),
		// Not the port: browsers send a cookie to every port of a host anyway,
		// and the server may move to another one.
		cookie:    "lif_session_" + devices.StoreHash(storeRoot)[:8],
		oldCookie: "lif_token_" + strconv.Itoa(a.addr.Port),
		path:      a.publicPath,
		secure:    a.secure(),
	}, nil
}

const callerKey = "lif-caller"

// caller is who sent a request that passed the guard: a signed-in device, or a
// script with the access token (no device).
type caller struct {
	device devices.Device
	token  bool
}

// manager reports whether the caller may pair and remove devices.
func (c caller) manager() bool { return c.token || c.device.Manager }

// callerOf returns the caller of a request; ok is false on a server that asks
// for no token.
func callerOf(c *gin.Context) (who caller, ok bool) {
	v, _ := c.Get(callerKey)
	who, ok = v.(caller)
	return who, ok
}

// guard lets a request pass that carries the access token or a session, or
// that asks for one of the public paths. Any other page a browser opens
// answers with the sign-in page, and everything else with 401.
func (s *signIn) guard(c *gin.Context) {
	r := c.Request
	if h := r.Header.Get("Authorization"); len(h) > len("Bearer ") && strings.EqualFold(h[:len("Bearer ")], "Bearer ") && s.isToken(h[len("Bearer "):]) {
		c.Set(callerKey, caller{token: true})
		c.Next()
		return
	}

	page := r.Method == http.MethodGet && !isWebSocketUpgrade(r) && !strings.HasPrefix(r.URL.Path, "/api/")
	cookie, device, signedIn := s.session(r)
	if page && s.isToken(r.URL.Query().Get("token")) {
		s.signInByLink(c, signedIn && device.Manager)
		return
	}

	if signedIn {
		c.Set(callerKey, caller{device: device})
		switch {
		case isWebSocketUpgrade(r):
			s.setCookie(c, cookie)
			ended, end := endable(r)
			c.Request = ended
			defer s.devices.Track(device.ID, end)()
		case page && acceptsHTML(r):
			s.setCookie(c, cookie)
		}
		c.Next()
		return
	}

	path := r.URL.EscapedPath()
	switch {
	case page && (path == signInPath || publicFiles[path]), r.Method == http.MethodPost && path == signInPath && !isWebSocketUpgrade(r):
		c.Next()
	case page && acceptsHTML(r) && strings.Count(path, "/") <= maxSignInDepth:
		// The page takes the place of the one asked for, and leads back to it.
		serveSignInPage(c, http.StatusOK, signInPage{Next: r.URL.RequestURI()})
	default:
		c.Header("WWW-Authenticate", "Bearer")
		deny(c, http.StatusUnauthorized, "lif-serve: sign-in required. Open the address printed at startup in a browser; a script sends \"Authorization: Bearer <access token>\".")
	}
}

func (s *signIn) isToken(got string) bool {
	return subtle.ConstantTimeCompare([]byte(got), []byte(s.token)) == 1
}

// session returns the device a request is signed in as, and its cookie. A
// browser may hold two cookies of the name, for two paths of one host.
func (s *signIn) session(r *http.Request) (cookie string, d devices.Device, ok bool) {
	for _, ck := range r.CookiesNamed(s.cookie) {
		if d, ok = s.devices.Check(ck.Value); ok {
			return ck.Value, d, true
		}
	}
	return "", devices.Device{}, false
}

// setCookie gives the browser its session for another 30 days.
func (s *signIn) setCookie(c *gin.Context, value string) {
	s.writeCookie(c, s.cookie, value, s.path, int(devices.Lifetime.Seconds()))
}

func (s *signIn) writeCookie(c *gin.Context, name, value, path string, maxAge int) {
	http.SetCookie(c.Writer, &http.Cookie{Name: name, Value: value, Path: path, MaxAge: maxAge, HttpOnly: true, Secure: s.secure, SameSite: http.SameSiteLaxMode})
}

// start signs the browser in and gives it the cookie. A session it had before
// ends: one browser is one device.
func (s *signIn) start(c *gin.Context, name string, manager bool) (devices.Device, error) {
	cookie, device, err := s.devices.SignIn(name, manager)
	if err != nil {
		log.Printf("[lif] warning: sign-in failed: %v", err)
		return device, err
	}
	if _, old, ok := s.session(c.Request); ok {
		_ = s.devices.Remove(old.ID) // left over it is a row nobody holds the cookie of
	}
	s.setCookie(c, cookie)
	if _, err := c.Request.Cookie(s.oldCookie); err == nil {
		s.writeCookie(c, s.oldCookie, "", "/", -1)
	}
	return device, nil
}

// signInByLink answers the address printed at startup, which ends in
// ?token=<token>: the browser becomes a manager, unless it is one, and goes on
// to the same address without the token.
func (s *signIn) signInByLink(c *gin.Context, isManager bool) {
	r := c.Request
	if !isManager {
		if _, err := s.start(c, browserName(r.UserAgent()), true); err != nil {
			deny(c, http.StatusInternalServerError, "lif-serve: the sign-in could not be saved; the server log has the reason.")
			return
		}
	}
	q := r.URL.Query()
	q.Del("token")
	// Only the last segment of the path stays, behind "./": the target can
	// neither name another host ("//host") nor read as a scheme.
	path := r.URL.EscapedPath()
	target := "./" + path[strings.LastIndex(path, "/")+1:]
	if len(q) > 0 {
		target += "?" + q.Encode()
	}
	seeOther(c, target)
}

// seeOther answers 303 with a relative Location: a proxy in front of the
// server may have stripped a prefix this server does not know, and "./" leads
// to the right place under any prefix. Not c.Redirect: http.Redirect turns a
// relative target absolute, against the path as this server sees it.
func seeOther(c *gin.Context, target string) {
	c.Header("Cache-Control", "no-store")
	c.Header("Location", target)
	c.AbortWithStatus(http.StatusSeeOther)
}

func acceptsHTML(r *http.Request) bool {
	return strings.Contains(strings.Join(r.Header.Values("Accept"), ","), "text/html")
}

// registerSignIn adds /signin and /signout. On a server without a token there
// is nothing to sign in to, and both lead to the start page.
func registerSignIn(router *gin.Engine, access serveAccess) {
	s := access.signIn
	if s == nil {
		home := func(c *gin.Context) { seeOther(c, "./") }
		router.GET(signInPath, home)
		router.POST(signInPath, home)
		router.POST("/signout", home)
		return
	}
	router.GET(signInPath, s.handlePage)
	router.POST(signInPath, s.handleForm)
	router.POST("/signout", s.handleSignOut)
}

// handlePage shows the sign-in page. A code in the address only fills the
// field: the preview a messenger makes of the link must not spend it.
func (s *signIn) handlePage(c *gin.Context) {
	if _, ok := callerOf(c); ok {
		seeOther(c, "./")
		return
	}
	var page signInPage
	if code := withoutSpaces(c.Query("code")); len(code) == 8 && isDigits(code) {
		page.Code = code[:4] + " " + code[4:]
	}
	serveSignInPage(c, http.StatusOK, page)
}

// maxSignInForm bounds the body of POST /signin, which anyone may send.
const maxSignInForm = 4 << 10

// handleForm signs a browser in with a pairing code or the access token.
func (s *signIn) handleForm(c *gin.Context) {
	r := c.Request
	r.Body = http.MaxBytesReader(c.Writer, r.Body, maxSignInForm)
	if err := r.ParseForm(); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			deny(c, http.StatusRequestEntityTooLarge, "lif-serve: the sign-in form is too large")
			return
		}
		deny(c, http.StatusBadRequest, "lif-serve: the sign-in form cannot be read")
		return
	}
	form := r.PostForm // not r.Form: a code in the address signs nobody in
	name := deviceName(form.Get("name"), r.UserAgent())
	page := signInPage{Name: name, Next: form.Get("next")}

	var err error
	code := withoutSpaces(form.Get("code"))
	switch {
	case s.isToken(strings.TrimSpace(form.Get("code"))):
		_, err = s.start(c, name, true)
	case isDigits(code):
		err = s.pairing.Use(code, func() (devices.Device, error) { return s.start(c, name, false) })
	default:
		err = errWrongToken
	}
	switch {
	case err == nil:
		seeOther(c, nextPage(page.Next))
		return
	case errors.Is(err, devices.ErrWrongCode):
		page.Error = "This code does not work. Codes work once and for five minutes."
	case errors.Is(err, devices.ErrTooManyTries):
		page.Error = "Too many wrong tries. Get a new code on your computer."
	case errors.Is(err, errWrongToken):
		page.Error = "This access token is not right."
	default:
		page.Error = "The sign-in could not be saved. Try again."
		serveSignInPage(c, http.StatusInternalServerError, page)
		return
	}
	serveSignInPage(c, http.StatusUnauthorized, page)
}

var errWrongToken = errors.New("wrong access token")

// handleSignOut ends the session of the browser that asks. The sign-in page is
// what "./" then shows.
func (s *signIn) handleSignOut(c *gin.Context) {
	if who, _ := callerOf(c); !who.token {
		if err := s.devices.Remove(who.device.ID); err != nil && !errors.Is(err, devices.ErrUnknown) {
			log.Printf("[lif] warning: sign-out failed: %v", err)
			deny(c, http.StatusInternalServerError, "lif-serve: the sign-out could not be saved; the server log has the reason. This device is still signed in.")
			return
		}
		s.writeCookie(c, s.cookie, "", s.path, -1)
	}
	seeOther(c, "./")
}

// maxNextLength bounds the address the sign-in page carries along.
const maxNextLength = 2048

// nextPage turns the address asked for before the sign-in, as this server saw
// it, into a Location relative to /signin. The form can hold anything, so only
// a plain path of this server passes; everything else leads to the start page.
// The target starts with "./" and has no "..": it can neither name another
// host nor leave the prefix a proxy stripped. An access token in the query
// does not go along.
func nextPage(next string) string {
	const home = "./"
	u, err := url.Parse(next)
	if err != nil || len(next) > maxNextLength || u.Scheme != "" || u.Host != "" || u.User != nil || u.Opaque != "" || !strings.HasPrefix(u.Path, "/") {
		return home
	}
	path := strings.TrimPrefix(u.EscapedPath(), "/")
	// u.Path is decoded: a browser reads "%2e%2e" as "..", and "\" as "/".
	if strings.Contains(u.Path, `\`) || strings.Contains(u.Path, "//") {
		return home
	}
	for segment := range strings.SplitSeq(u.Path, "/") {
		if segment == "." || segment == ".." {
			return home
		}
	}
	query := u.RawQuery
	if q := u.Query(); q.Has("token") {
		q.Del("token")
		query = q.Encode()
	}
	if query != "" {
		query = "?" + query
	}
	return home + path + query
}

func isDigits(s string) bool {
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func withoutSpaces(s string) string { return strings.Join(strings.Fields(s), "") }

// maxDeviceName is the longest device name kept, in characters.
const maxDeviceName = 60

// deviceName is the name a person gave the device, on one line and without
// control characters, or the kind of the browser without one.
func deviceName(name, userAgent string) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return ' '
		}
		if !unicode.IsPrint(r) || r == unicode.ReplacementChar {
			return -1
		}
		return r
	}, name)
	name = strings.Join(strings.Fields(name), " ")
	if name == "" {
		return browserName(userAgent)
	}
	if runes := []rune(name); len(runes) > maxDeviceName {
		name = strings.TrimSpace(string(runes[:maxDeviceName]))
	}
	return name
}

// browserName names the kind of device from the User-Agent header.
func browserName(userAgent string) string {
	for _, kind := range []struct{ mark, name string }{
		{"iPhone", "iPhone"},
		{"iPad", "iPad"},
		{"Android", "Android device"},
		{"Macintosh", "Mac"},
		{"Windows", "Windows computer"},
		{"Linux", "Linux computer"},
	} {
		if strings.Contains(userAgent, kind.mark) {
			return kind.name
		}
	}
	return "Browser"
}

//go:embed signin.html
var signInHTML string

var signInTemplate = template.Must(template.New("signin").Parse(signInHTML))

// maxSignInDepth is the number of slashes of a path above which the sign-in
// page does not take its place: no page of the UI lies that deep.
const maxSignInDepth = 8

// signInPage is what the sign-in page shows.
type signInPage struct {
	Root  string // relative URL of the app root from the address of the page
	Code  string // fills the field, not used by itself
	Name  string
	Next  string // the page asked for (see nextPage)
	Error string

	CodeWrong bool // the error is about the code field
}

// serveSignInPage answers with the sign-in page. It works without a script,
// and under any prefix a proxy stripped.
func serveSignInPage(c *gin.Context, status int, page signInPage) {
	r := c.Request
	page.Root = "./"
	if depth := strings.Count(r.URL.EscapedPath(), "/") - 1; depth > 0 {
		page.Root = strings.Repeat("../", depth)
	}
	if page.Name == "" {
		page.Name = browserName(r.UserAgent())
	}
	// The page never carries the token of a link that did not work.
	if page.Next = strings.TrimPrefix(nextPage(page.Next), "."); page.Next == "/" {
		page.Next = ""
	}
	page.CodeWrong = status == http.StatusUnauthorized
	var body strings.Builder
	if err := signInTemplate.Execute(&body, page); err != nil {
		panic(fmt.Errorf("sign-in page: %w", err)) // the template is part of the binary
	}
	h := c.Writer.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")
	// Not no-referrer: the form would then send "Origin: null" and be refused.
	h.Set("Referrer-Policy", "same-origin")
	h.Set("X-Content-Type-Options", "nosniff")
	c.Data(status, "text/html; charset=utf-8", []byte(body.String()))
	c.Abort()
}
