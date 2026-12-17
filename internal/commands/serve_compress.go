package commands

import (
	"compress/gzip"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"sync"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

// gzipMinBytes is the body size from which a response is compressed. Below it
// the gzip header and trailer cost more than they save.
const gzipMinBytes = 1024

// gzipPool reuses writers; a gzip.Writer allocates about 800 KB of state.
var gzipPool = sync.Pool{New: func() any { return gzip.NewWriter(nil) }}

// gqlWebsocketCompression is the permessage-deflate mode of the GraphQL
// WebSocket. No context takeover: the sliding window is not kept per
// connection, which bounds the memory of many idle sockets. The big INITIAL_SNAPSHOT
// is one message, which the mode compresses as well as takeover does.
const gqlWebsocketCompression = coderws.CompressionNoContextTakeover

// compressMiddleware gzips the responses of text-like content once they reach
// gzipMinBytes, for a client that offers gzip. WebSocket upgrades, range
// requests and responses that carry a Content-Encoding already pass untouched.
func compressMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		r := c.Request
		if !acceptsGzip(r) || r.Method == http.MethodHead || r.Header.Get("Upgrade") != "" || r.Header.Get("Range") != "" {
			c.Next()
			return
		}
		w := &gzipResponseWriter{ResponseWriter: c.Writer}
		c.Writer = w
		defer w.finish()
		c.Next()
	}
}

// acceptsGzip reports whether the Accept-Encoding header of r offers gzip with
// a quality above zero.
func acceptsGzip(r *http.Request) bool {
	for _, v := range r.Header.Values("Accept-Encoding") {
		for _, part := range strings.Split(v, ",") {
			name, params, _ := strings.Cut(strings.TrimSpace(part), ";")
			if !strings.EqualFold(strings.TrimSpace(name), "gzip") {
				continue
			}
			if q, ok := strings.CutPrefix(strings.ReplaceAll(params, " ", ""), "q="); ok {
				if f, err := strconv.ParseFloat(q, 64); err == nil && f == 0 {
					return false
				}
			}
			return true
		}
	}
	return false
}

// compressibleType reports whether a Content-Type names a format that gzip
// shrinks. Images, fonts and archives are compressed already.
func compressibleType(contentType string) bool {
	mt, _, err := mime.ParseMediaType(contentType)
	if err != nil {
		return false
	}
	switch {
	case strings.HasPrefix(mt, "text/"),
		strings.HasSuffix(mt, "+json"), strings.HasSuffix(mt, "+xml"):
		return true
	}
	switch mt {
	case "application/json", "application/javascript", "application/xml", "application/wasm", "image/svg+xml":
		return true
	}
	return false
}

// gzipResponseWriter holds back the first gzipMinBytes of the body. Once more
// follows it starts gzip; when the handler ends first, the body goes out as it
// is and net/http sets its Content-Length.
type gzipResponseWriter struct {
	gin.ResponseWriter
	pending []byte
	decided bool
	gz      *gzip.Writer // nil when the response goes out uncompressed
}

func (w *gzipResponseWriter) Write(p []byte) (int, error) {
	if !w.decided {
		if len(w.pending)+len(p) < gzipMinBytes {
			w.pending = append(w.pending, p...)
			return len(p), nil
		}
		w.decide(true)
		if err := w.release(); err != nil {
			return 0, err
		}
	}
	return w.out(p)
}

func (w *gzipResponseWriter) WriteString(s string) (int, error) {
	return w.Write([]byte(s))
}

// WriteHeaderNow commits the header, which needs the compression decision. A
// streaming handler that flushes early gets gzip when its type allows it.
func (w *gzipResponseWriter) WriteHeaderNow() {
	if !w.decided {
		w.decide(true)
		_ = w.release()
	}
	w.ResponseWriter.WriteHeaderNow()
}

func (w *gzipResponseWriter) Flush() {
	w.WriteHeaderNow()
	if w.gz != nil {
		_ = w.gz.Flush()
	}
	w.ResponseWriter.Flush()
}

// Unwrap lets http.ResponseController reach the connection.
func (w *gzipResponseWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// decide fixes whether the response is compressed. big says the body reached
// gzipMinBytes or is open ended.
func (w *gzipResponseWriter) decide(big bool) {
	w.decided = true
	h := w.Header()
	if !big || h.Get("Content-Encoding") != "" || !compressibleType(h.Get("Content-Type")) || !bodyAllowed(w.Status()) {
		return
	}
	h.Add("Vary", "Accept-Encoding")
	h.Set("Content-Encoding", "gzip")
	h.Del("Content-Length")
	if et := h.Get("Etag"); et != "" && !strings.HasPrefix(et, "W/") {
		h.Set("Etag", "W/"+et) // a strong validator promises identical bytes
	}
	w.gz = gzipPool.Get().(*gzip.Writer)
	w.gz.Reset(w.ResponseWriter)
}

// bodyAllowed reports whether a response with this status carries a body.
func bodyAllowed(status int) bool {
	return status >= 200 && status != http.StatusNoContent && status != http.StatusNotModified
}

// release sends the held-back bytes after the decision.
func (w *gzipResponseWriter) release() error {
	p := w.pending
	w.pending = nil
	if len(p) == 0 {
		return nil
	}
	_, err := w.out(p)
	return err
}

func (w *gzipResponseWriter) out(p []byte) (int, error) {
	if w.gz != nil {
		return w.gz.Write(p)
	}
	return w.ResponseWriter.Write(p)
}

// finish ends the response when the handler returns.
func (w *gzipResponseWriter) finish() {
	if !w.decided {
		w.decide(false)
		_ = w.release()
		return
	}
	if w.gz != nil {
		_ = w.gz.Close()
		gzipPool.Put(w.gz)
		w.gz = nil
	}
}
