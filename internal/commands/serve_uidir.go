package commands

import (
	"net/http"

	"github.com/rierek/lif/internal/web"
)

// newUIHandler serves the web UI: the build in dir (--ui-dir) or, without it,
// the one embedded in the binary. A build in dir that cannot be served is an
// error, so the server fails at start.
func newUIHandler(dir string) (http.Handler, error) {
	if dir == "" {
		return web.Handler(), nil
	}
	return web.HandlerForDir(dir)
}

// uiStartupLine is the startup notice about the web UI, empty when the
// embedded build is there.
func uiStartupLine(dir string) string {
	if dir != "" {
		return "[lif] Web UI: serving the build in " + dir
	}
	if !web.Built() {
		return "[lif] WARNING: the web UI is not built into this binary; run just build"
	}
	return ""
}
