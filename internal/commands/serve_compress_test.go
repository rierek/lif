package commands

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

// rawGet sends one request with the Accept-Encoding header as given and
// returns the response with its body still encoded.
func rawGet(t *testing.T, url, acceptEncoding string, hdr http.Header) (*http.Response, []byte) {
	t.Helper()
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range hdr {
		req.Header[k] = v
	}
	if acceptEncoding != "" {
		req.Header.Set("Accept-Encoding", acceptEncoding)
	}
	// An explicit transport that does not decode for us.
	client := &http.Client{Transport: &http.Transport{DisableCompression: true}}
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return resp, body
}

func gunzip(t *testing.T, data []byte) string {
	t.Helper()
	zr, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("body is not gzip: %v", err)
	}
	out, err := io.ReadAll(zr)
	if err != nil {
		t.Fatalf("reading gzip body: %v", err)
	}
	return string(out)
}

func compressTestRouter(t *testing.T) (*httptest.Server, string) {
	t.Helper()
	dir := t.TempDir()
	big := strings.Repeat("function x(){return 1}\n", 400) // ~9 KB
	for name, content := range map[string]string{
		"app.js":    big,
		"small.js":  "var a=1;",
		"photo.png": big, // same bytes, type already compressed
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(compressMiddleware())
	r.GET("/json/:n", func(c *gin.Context) {
		n := 0
		for _, ch := range c.Param("n") {
			n = n*10 + int(ch-'0')
		}
		c.JSON(200, gin.H{"v": strings.Repeat("a", n)})
	})
	r.GET("/chunks", func(c *gin.Context) {
		c.Header("Content-Type", "text/plain")
		for range 100 {
			_, _ = c.Writer.WriteString(strings.Repeat("b", 50))
		}
	})
	r.GET("/stream", func(c *gin.Context) {
		c.Header("Content-Type", "text/event-stream")
		_, _ = c.Writer.WriteString("data: 1\n\n")
		c.Writer.Flush()
		_, _ = c.Writer.WriteString("data: 2\n\n")
	})
	r.GET("/nocontent", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	r.GET("/deadline", func(c *gin.Context) {
		if err := http.NewResponseController(c.Writer).SetWriteDeadline(time.Time{}); err != nil {
			c.String(500, err.Error())
			return
		}
		c.String(200, "ok")
	})
	r.NoRoute(gin.WrapH(http.FileServer(http.Dir(dir))))

	srv := httptest.NewServer(r)
	t.Cleanup(srv.Close)
	return srv, srv.URL
}

func TestCompressGzipsLargeResponses(t *testing.T) {
	_, url := compressTestRouter(t)

	t.Run("json above 1 KB", func(t *testing.T) {
		resp, body := rawGet(t, url+"/json/5000", "gzip", nil)
		if resp.Header.Get("Content-Encoding") != "gzip" {
			t.Fatalf("Content-Encoding = %q, want gzip", resp.Header.Get("Content-Encoding"))
		}
		if resp.Header.Get("Vary") != "Accept-Encoding" {
			t.Errorf("Vary = %q", resp.Header.Get("Vary"))
		}
		var got map[string]string
		if err := json.Unmarshal([]byte(gunzip(t, body)), &got); err != nil || len(got["v"]) != 5000 {
			t.Errorf("decoded body wrong: %v len=%d", err, len(got["v"]))
		}
		if len(body) > 500 {
			t.Errorf("body is %d bytes, not compressed", len(body))
		}
	})

	t.Run("static file above 1 KB", func(t *testing.T) {
		resp, body := rawGet(t, url+"/app.js", "gzip, deflate, br", nil)
		if resp.Header.Get("Content-Encoding") != "gzip" {
			t.Fatalf("Content-Encoding = %q, want gzip", resp.Header.Get("Content-Encoding"))
		}
		if got := gunzip(t, body); got != strings.Repeat("function x(){return 1}\n", 400) {
			t.Errorf("decoded static file differs (%d bytes)", len(got))
		}
	})

	t.Run("body written in small chunks", func(t *testing.T) {
		resp, body := rawGet(t, url+"/chunks", "gzip", nil)
		if resp.Header.Get("Content-Encoding") != "gzip" {
			t.Fatal("chunked body above 1 KB not compressed")
		}
		if got := gunzip(t, body); got != strings.Repeat("b", 5000) {
			t.Errorf("decoded chunks wrong (%d bytes)", len(got))
		}
	})

	t.Run("flushed stream still decodes", func(t *testing.T) {
		resp, body := rawGet(t, url+"/stream", "gzip", nil)
		if resp.Header.Get("Content-Encoding") != "gzip" {
			t.Fatal("stream not compressed")
		}
		if got := gunzip(t, body); got != "data: 1\n\ndata: 2\n\n" {
			t.Errorf("decoded stream = %q", got)
		}
	})
}

// A cache keys on Vary, so every compressible response names Accept-Encoding,
// whatever the client offered and however small the body; other types do not.
func TestCompressVaryOnEveryCompressibleResponse(t *testing.T) {
	_, url := compressTestRouter(t)
	for _, tc := range []struct {
		name, path, accept string
		want               bool
	}{
		{"small json, gzip offered", "/json/100", "gzip", true},
		{"small json, nothing offered", "/json/100", "", true},
		{"large json, nothing offered", "/json/5000", "", true},
		{"refused gzip", "/json/5000", "gzip;q=0", true},
		{"png", "/photo.png", "gzip", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resp, _ := rawGet(t, url+tc.path, tc.accept, nil)
			if got := resp.Header.Get("Vary") == "Accept-Encoding"; got != tc.want {
				t.Errorf("Vary = %q, want Accept-Encoding: %v", resp.Header.Get("Vary"), tc.want)
			}
		})
	}
}

func TestCompressLeavesAlone(t *testing.T) {
	_, url := compressTestRouter(t)

	cases := []struct {
		name, path, accept string
		hdr                http.Header
	}{
		{"json at or below 1 KB", "/json/100", "gzip", nil},
		{"small static file", "/small.js", "gzip", nil},
		{"client without gzip", "/json/5000", "", nil},
		{"client that refuses gzip", "/json/5000", "gzip;q=0, br", nil},
		{"type already compressed", "/photo.png", "gzip", nil},
		{"range request", "/app.js", "gzip", http.Header{"Range": {"bytes=0-99"}}},
		{"cross-site request (BREACH)", "/json/5000", "gzip", http.Header{"Sec-Fetch-Site": {"cross-site"}}},
		{"refusal after another parameter", "/json/5000", "gzip;level=1;q=0", nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, body := rawGet(t, url+tc.path, tc.accept, tc.hdr)
			if enc := resp.Header.Get("Content-Encoding"); enc != "" {
				t.Errorf("Content-Encoding = %q, want none", enc)
			}
			if len(body) == 0 {
				t.Error("empty body")
			}
		})
	}

	t.Run("same-origin request keeps gzip", func(t *testing.T) {
		resp, _ := rawGet(t, url+"/json/5000", "gzip", http.Header{"Sec-Fetch-Site": {"same-origin"}})
		if resp.Header.Get("Content-Encoding") != "gzip" {
			t.Errorf("Content-Encoding = %q, want gzip", resp.Header.Get("Content-Encoding"))
		}
	})

	t.Run("no body status", func(t *testing.T) {
		resp, _ := rawGet(t, url+"/nocontent", "gzip", nil)
		if resp.StatusCode != http.StatusNoContent || resp.Header.Get("Content-Encoding") != "" {
			t.Errorf("status %d, Content-Encoding %q", resp.StatusCode, resp.Header.Get("Content-Encoding"))
		}
	})

	t.Run("write deadline control still reaches the connection", func(t *testing.T) {
		resp, body := rawGet(t, url+"/deadline", "gzip", nil)
		if resp.StatusCode != 200 || string(body) != "ok" {
			t.Errorf("status %d body %q", resp.StatusCode, body)
		}
	})
}

// The real binary: the compression sits in front of the GraphQL endpoint, the
// WebSocket upgrade still works and offers permessage-deflate, connections
// stay open and an unmatched /api/ path still answers 404.
func TestServeCompressionAndKeepAlive(t *testing.T) {
	p := startServeProcessWith(t, func(project, _ string) {
		for i := range 20 {
			id := fmt.Sprintf("beans-t%03d", i)
			doc := "---\n# " + id + "\ntitle: Item " + id + "\nstatus: todo\ntype: task\n---\n\nBody of " + id + "\n"
			if err := os.WriteFile(filepath.Join(project, ".lif", id+"--item.md"), []byte(doc), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	})

	t.Run("POST /api/graphql answers gzip", func(t *testing.T) {
		req, _ := http.NewRequest("POST", p.url("/api/graphql"), strings.NewReader(`{"query":"{items{id title body status type etag}}"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept-Encoding", "gzip")
		resp, err := (&http.Client{Transport: &http.Transport{DisableCompression: true}}).Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		if resp.Header.Get("Content-Encoding") != "gzip" {
			t.Fatalf("Content-Encoding = %q, want gzip; body %s", resp.Header.Get("Content-Encoding"), body)
		}
		var out struct {
			Data struct{ Items []map[string]any }
		}
		if err := json.Unmarshal([]byte(gunzip(t, body)), &out); err != nil || len(out.Data.Items) != 20 {
			t.Errorf("decoded answer is no GraphQL result of 20 items: %v", err)
		}
	})

	t.Run("WebSocket upgrade accepts permessage-deflate", func(t *testing.T) {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		c, resp, err := coderws.Dial(ctx, "ws://"+p.host+"/api/graphql", &coderws.DialOptions{
			Subprotocols:    []string{"graphql-transport-ws"},
			CompressionMode: coderws.CompressionNoContextTakeover,
		})
		if err != nil {
			t.Fatalf("upgrade failed: %v", err)
		}
		defer c.Close(coderws.StatusNormalClosure, "")
		if ext := resp.Header.Get("Sec-WebSocket-Extensions"); !strings.Contains(ext, "permessage-deflate") {
			t.Errorf("Sec-WebSocket-Extensions = %q, want permessage-deflate", ext)
		}
		if resp.Header.Get("Content-Encoding") != "" {
			t.Errorf("upgrade response carries Content-Encoding %q", resp.Header.Get("Content-Encoding"))
		}
		if sp := c.Subprotocol(); sp != "graphql-transport-ws" {
			t.Errorf("subprotocol = %q", sp)
		}
	})

	t.Run("one connection serves two requests", func(t *testing.T) {
		conn, err := net.Dial("tcp", p.host)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(10 * time.Second))
		br := bufio.NewReader(conn)
		for i := range 2 {
			if _, err := io.WriteString(conn, "GET /api/nothing HTTP/1.1\r\nHost: "+p.host+"\r\nAccept-Encoding: gzip\r\n\r\n"); err != nil {
				t.Fatalf("request %d: %v", i+1, err)
			}
			resp, err := http.ReadResponse(br, nil)
			if err != nil {
				t.Fatalf("response %d on the same connection: %v", i+1, err)
			}
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			if resp.StatusCode != http.StatusNotFound {
				t.Errorf("response %d: status %d, want 404 for an unmatched /api/ path", i+1, resp.StatusCode)
			}
			if resp.Close {
				t.Errorf("response %d closes the connection", i+1)
			}
		}
	})
}
