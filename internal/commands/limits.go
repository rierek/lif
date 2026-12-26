package commands

import (
	"context"
	"log"
	"net"
	"net/http"
	"runtime/debug"
	"sync"
	"time"

	"github.com/99designs/gqlgen/graphql"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	"github.com/gin-gonic/gin"
	"github.com/vektah/gqlparser/v2/ast"
)

const (
	// maxHeaderBytes caps the request header a connection may send before the
	// server drops it.
	maxHeaderBytes = 1 << 20 // 1 MB

	// maxRequestBodyBytes caps a single request body. GraphQL documents and
	// item bodies are far below this; agent image attachments are the largest
	// legitimate payload.
	maxRequestBodyBytes = 10 << 20 // 10 MB

	// maxWebSocketConnections caps concurrent upgraded connections across all
	// WebSocket endpoints. Each one holds a file descriptor and a goroutine for
	// its whole lifetime, so an unbounded count is a way to exhaust both.
	maxWebSocketConnections = 100

	// maxSubscriptionsPerSocket caps the open subscriptions of one GraphQL
	// WebSocket. The server recomputes each of them after every change; a page
	// of the web UI holds three.
	maxSubscriptionsPerSocket = 32
)

// maxBodyMiddleware bounds how much of a request body a handler can read.
// http.MaxBytesReader fails the read rather than buffering, so an oversized
// upload never becomes an allocation.
func maxBodyMiddleware(limit int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, limit)
		}
		c.Next()
	}
}

// connLimiter caps a number of concurrently open things. One limiter for the
// WebSocket connections is shared by every upgrade endpoint, because the
// resource they compete for — this process's file descriptors — is shared too;
// each GraphQL WebSocket has one for its subscriptions (see
// withSubscriptionSlots).
type connLimiter struct {
	max  int
	mu   sync.Mutex
	open int
}

func newConnLimiter(max int) *connLimiter {
	return &connLimiter{max: max}
}

// acquire takes a slot, reporting whether one was free.
func (l *connLimiter) acquire() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.open >= l.max {
		return false
	}
	l.open++
	return true
}

func (l *connLimiter) release() {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.open > 0 {
		l.open--
	}
}

// Middleware rejects an upgrade request once the cap is reached, before the
// handshake completes. Plain requests pass through uncounted: they return in
// milliseconds, while an upgraded connection lives until the client leaves.
//
// The slot is held for the length of the handler because both WebSocket
// handlers block for the lifetime of the connection — gqlgen's transport runs
// its read loop inside ServeHTTP, and handleTerminalWS does the same.
func (l *connLimiter) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !isWebSocketUpgrade(c.Request) {
			c.Next()
			return
		}
		if !l.acquire() {
			c.AbortWithStatus(http.StatusServiceUnavailable)
			return
		}
		defer l.release()
		c.Next()
	}
}

type subscriptionSlotsKey struct{}

// withSubscriptionSlots gives each GraphQL WebSocket its own limiter; it runs
// once per connection, as the InitFunc of the transport.
func withSubscriptionSlots(ctx context.Context, _ transport.InitPayload) (context.Context, *transport.InitPayload, error) {
	return context.WithValue(ctx, subscriptionSlotsKey{}, newConnLimiter(maxSubscriptionsPerSocket)), nil, nil
}

// limitSubscriptions refuses a subscription while its WebSocket holds
// maxSubscriptionsPerSocket others; those go on. A subscription sent without a
// WebSocket is refused too: gqlgen would answer a POST with the first event,
// whenever that comes, past the limits and the removal of the device.
func limitSubscriptions(ctx context.Context, next graphql.OperationHandler) graphql.ResponseHandler {
	if graphql.GetOperationContext(ctx).Operation.Operation == ast.Subscription {
		slots, ok := ctx.Value(subscriptionSlotsKey{}).(*connLimiter)
		if !ok {
			return graphql.OneShot(graphql.ErrorResponse(ctx, "a subscription needs a WebSocket"))
		}
		if !slots.acquire() {
			return graphql.OneShot(graphql.ErrorResponse(ctx, "this connection holds %d subscriptions, the most it may have", maxSubscriptionsPerSocket))
		}
		context.AfterFunc(ctx, slots.release) // the context ends with the subscription
	}
	return next(ctx)
}

// isWebSocketUpgrade reports whether the request may become a WebSocket: it
// has an Upgrade header, whatever that holds. The WebSocket libraries accept
// more spellings of the handshake than one check here could follow, and a
// socket the guards take for a plain request would escape the limits and the
// removal of its device.
func isWebSocketUpgrade(r *http.Request) bool {
	return len(r.Header.Values("Upgrade")) > 0
}

type netConnKey struct{}

// endedSocketGrace is how long the client of an ended WebSocket has to answer
// the close, before its connection is cut.
const endedSocketGrace = 500 * time.Millisecond

// endable gives the handler of a WebSocket a context that end cancels, and
// cuts the connection of a client that does not close it in time.
func endable(r *http.Request) (_ *http.Request, end func()) {
	ctx, cancel := context.WithCancel(r.Context())
	return r.WithContext(ctx), func() {
		cancel()
		if conn, ok := ctx.Value(netConnKey{}).(net.Conn); ok {
			time.AfterFunc(endedSocketGrace, func() { _ = conn.Close() })
		}
	}
}

// recoverPanic answers a handler that panicked with 500 and logs where. Unlike
// gin.Recovery it never logs the request headers: they carry the session
// cookie.
func recoverPanic(c *gin.Context) {
	defer func() {
		if reason := recover(); reason != nil {
			log.Printf("[lif] panic in %s %q: %v\n%s", c.Request.Method, c.Request.URL.Path, reason, debug.Stack())
			c.AbortWithStatus(http.StatusInternalServerError)
		}
	}()
	c.Next()
}

// newHTTPServer builds the server with the timeouts and header limit the
// service runs with.
func newHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:           addr,
		Handler:        handler,
		ReadTimeout:    15 * time.Second,
		WriteTimeout:   15 * time.Second,
		IdleTimeout:    60 * time.Second,
		MaxHeaderBytes: maxHeaderBytes,
		ConnContext: func(ctx context.Context, conn net.Conn) context.Context {
			return context.WithValue(ctx, netConnKey{}, conn)
		},
	}
}

// exemptWriteTimeout clears the write deadline of one request. net/http arms
// WriteTimeout once it has read the request headers, so a handler that runs
// longer than the timeout writes its response to a closed connection. A
// mutation that runs a hook or a gate is such a handler: the write is already
// committed when the client sees a failure, and a repeat would duplicate a
// createItem. Only the request that carries this handler is exempt; every
// other route keeps the WriteTimeout of newHTTPServer. gin's writer unwraps to
// the net/http writer, so the controller reaches the connection.
func exemptWriteTimeout() gin.HandlerFunc {
	return func(c *gin.Context) {
		_ = http.NewResponseController(c.Writer).SetWriteDeadline(time.Time{})
		c.Next()
	}
}
