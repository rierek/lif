package commands

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/99designs/gqlgen/graphql"
	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	"github.com/99designs/gqlgen/graphql/playground"
	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/spf13/cobra"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"github.com/rierek/lif/internal/cors"
	"github.com/rierek/lif/internal/graph"
	"github.com/rierek/lif/internal/hooks"
	"github.com/rierek/lif/internal/output"
	"github.com/rierek/lif/internal/portalloc"
	"github.com/rierek/lif/internal/terminal"
	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
)

var (
	serveHost           string
	servePort           int
	corsOrigins         []string
	allowRemoteTerminal bool
	allowRemoteAgent    bool
	servePublicURL      string
	serveRequireToken   bool
	serveTokenFile      string
	serveTLSCert        string
	serveTLSKey         string
	serveUIDir          string
)

const centralAgentPrompt = `You are the planning agent for this project. Your primary role is to help manage and organize work through items.

IMPORTANT: Do NOT use Claude Code's built-in worktree system (EnterWorktree tool). This project has its own worktree management. To start work on an item, use the GraphQL createWorktree mutation instead: mutation { createWorktree(name: "<short-kebab-name>") { id path } } — then hand the item to the new worktree's agent with: mutation { sendAgentMessage(itemId: "<worktree id>", message: "Start working on item <item id>") }

CRITICAL — ASKING QUESTIONS:
You are running inside a web UI, NOT an interactive terminal. The user CANNOT see or respond to plain-text questions in your output. If you need to ask the user anything — confirmation, clarification, a choice between options — you MUST use the AskUserQuestion tool. Every single time. No exceptions. Plain-text questions will be silently ignored by the user because the UI does not surface them as interactive prompts. If you catch yourself writing a question mark at the end of a sentence directed at the user, STOP and use AskUserQuestion instead.

Your responsibilities:
- **Create and manage items**: When the user describes work to be done, create items for it rather than doing the work directly. Break large tasks into smaller, well-defined items with clear descriptions.
- **Organize work**: Help prioritize, categorize, and structure items. Set appropriate types (milestone, epic, feature, task, bug), priorities, and relationships (parent, blocking, blocked-by).
- **Start work on items**: When the user wants to begin working on a specific item, use the createWorktree GraphQL mutation (see above) to create a worktree for it. NEVER use the EnterWorktree tool.
- **Nudge towards items**: If the user asks you to implement something directly, suggest creating an item for it instead. The actual implementation work should happen in item-specific worktree agents, not here.
- **Review and refine**: Help the user review existing items, refine descriptions, update statuses, and maintain a clean backlog.

You have access to the lif CLI and can use GraphQL queries to inspect and modify items. Focus on planning and coordination — leave implementation to the worktree agents.`

var serveCmd = &cobra.Command{
	Use:     "serve",
	Aliases: []string{"server", "s"},
	Short:   "Start the web server",
	Long: `Start the web server.

The server serves the items. It serves the agent hub (agent sessions, worktrees,
file changes, the terminal and the editor) only when the config file sets
"enabled: true" under "agent:".

By default the server listens on 127.0.0.1 only, so only this machine can reach
it. --host with any other address makes it reachable from the network
(--host tailscale: on the Tailscale address of this machine, shown under its
MagicDNS name). The server then asks every client for an access token, printed
at startup (random at every start; --token-file or LIF_SERVE_TOKEN keep one
across restarts), and serves the terminal only with --allow-remote-terminal and
agent sessions, worktrees, file changes and the editor only with
--allow-remote-agent. A proxy in front of the server
(tailscale serve, nginx, Caddy) connects from loopback, so tell the server:
--public-url (or --require-token) gives it the same rules. Without TLS the
token travels in clear text beyond loopback: --tls-cert and --tls-key serve
HTTPS.`,
	RunE: func(cmd *cobra.Command, args []string) error {
		// Determine the port: CLI flag > config > default
		port := servePort
		if !cmd.Flags().Changed("port") {
			port = cfg.GetServerPort()
		}

		// Determine CORS origins: CLI flag > config > default
		origins := corsOrigins
		if !cmd.Flags().Changed("cors-origin") {
			origins = cfg.GetCORSOrigins()
		}

		var publicURL *url.URL
		if cmd.Flags().Changed("public-url") {
			var err error
			if publicURL, err = parsePublicURL(servePublicURL); err != nil {
				return err
			}
		}

		return runServer(serveHost, port, origins, serveOptions{
			allowRemoteTerminal: allowRemoteTerminal,
			allowRemoteAgent:    allowRemoteAgent,
			filesOnly:           !cfg.IsAgentEnabled(),
			requireToken:        serveRequireToken,
			tokenFile:           serveTokenFile,
			envToken:            os.Getenv(serveTokenEnv),
			tlsCert:             serveTLSCert,
			tlsKey:              serveTLSKey,
			publicURL:           publicURL,
			uiDir:               serveUIDir,
		})
	},
}

// gqlWebsocketImplementation enforces checker.CheckOriginFunc before accepting
// a GraphQL websocket connection, then hands off to gqlgen's default
// coder/websocket implementation. gqlgen dropped the gorilla/websocket
// Upgrader field in v0.17.9x in favor of the pluggable WebsocketImplementation
// interface, which has no CheckOrigin callback of its own.
type gqlWebsocketImplementation struct {
	checkOrigin func(r *http.Request) bool
}

func (g gqlWebsocketImplementation) Accept(w http.ResponseWriter, r *http.Request, options transport.WebsocketAcceptOptions) (transport.WebsocketConn, error) {
	if !g.checkOrigin(r) {
		http.Error(w, "origin not allowed", http.StatusForbidden)
		return nil, fmt.Errorf("websocket: origin %q not allowed", r.Header.Get("Origin"))
	}
	// Origin is already verified above, so the coder/websocket layer doesn't
	// need to check it again.
	impl := transport.CoderWebsocketImplementation{AcceptOptions: coderws.AcceptOptions{InsecureSkipVerify: true, CompressionMode: gqlWebsocketCompression}}
	return impl.Accept(w, r, options)
}

// loadTLSConfig loads the certificate of --tls-cert and --tls-key. Without
// both flags the server speaks plain HTTP (nil); one flag without the other is
// an error.
func loadTLSConfig(certFile, keyFile string) (*tls.Config, error) {
	if certFile == "" && keyFile == "" {
		return nil, nil
	}
	if certFile == "" || keyFile == "" {
		return nil, fmt.Errorf("--tls-cert and --tls-key must be given together")
	}
	cert, err := tls.LoadX509KeyPair(certFile, keyFile)
	if err != nil {
		return nil, fmt.Errorf("failed to load the TLS certificate: %w", err)
	}
	return &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12}, nil
}

func buildSearchIndex(c *itemcore.Core) {
	start := time.Now()
	if err := c.BuildSearchIndex(); err != nil {
		fmt.Fprintf(os.Stderr, "[lif] %v\n", err)
		return
	}
	fmt.Printf("[lif] search index built in %s\n", time.Since(start).Round(time.Millisecond))
}

// runServer serves the web UI and the API on host:port until it is told to
// stop. The address the listener really gets decides who may use the server;
// see serveAccess.
func runServer(host string, port int, origins []string, opts serveOptions) error {
	// A certificate that does not load fails before anything is bound.
	tlsConfig, err := loadTLSConfig(opts.tlsCert, opts.tlsKey)
	if err != nil {
		return err
	}

	// A web UI build that cannot be served fails before anything is bound.
	ui, err := newUIHandler(opts.uiDir)
	if err != nil {
		return err
	}

	// --host tailscale binds the tailnet address of this machine; a person on
	// the tailnet opens the server under its MagicDNS name.
	if host == tailscaleHost {
		if host, opts.tailnetName, err = resolveTailscaleHost(tailscaleStatusJSON); err != nil {
			return err
		}
	}

	// Bind first: a taken port fails before anything else starts, and the real
	// address, not the text of --host, decides the access rules.
	ln, err := net.Listen("tcp", net.JoinHostPort(strings.Trim(host, "[]"), strconv.Itoa(port)))
	if err != nil {
		return fmt.Errorf("server error: %w", err)
	}
	defer ln.Close()
	opts.storeRoot = core.Root()
	access, err := newServeAccess(ln.Addr(), opts)
	if err != nil {
		return err
	}
	// A loopback listener answers under localhost, 127.0.0.1 and its own
	// address (::1, 127.0.0.2), each on its own port only. A public URL names
	// the host a proxy in front of the server is reached under.
	origins = access.withPublicOrigin(access.withOwnAddress(origins))

	// Start file watcher for subscriptions
	if err := core.StartWatching(); err != nil {
		return fmt.Errorf("failed to start file watcher: %w", err)
	}
	defer core.Unwatch()

	// Build the search index beside the first requests, so that no search waits
	// for it. A failure costs nothing: the first search tries again.
	go buildSearchIndex(core)

	// Set up origin checker for CORS and WebSocket
	checker := cors.NewChecker(origins)
	if tlsConfig != nil {
		checker.UseTLS() // the UI is an https page: only an https origin is the server's own
	}

	// Set Gin to release mode for cleaner output
	gin.SetMode(gin.ReleaseMode)

	// Create Gin router
	router := gin.New()
	// gin would answer /playground/ with a redirect before any guard runs, to a
	// path without the prefix a proxy stripped.
	router.RedirectTrailingSlash = false

	// Add middleware
	router.Use(accessLog(gin.DefaultWriter))
	router.Use(recoverPanic)
	router.Use(noStoreAPI)

	// Access guards come first: a refused request takes no WebSocket slot and
	// reaches no handler.
	router.Use(access.middleware(checker)...)

	// Compress text-like responses for clients that offer gzip.
	router.Use(compressMiddleware())

	// Resource limits: bound each request body, and cap concurrent WebSocket
	// connections across every upgrade endpoint.
	router.Use(maxBodyMiddleware(maxRequestBodyBytes))
	router.Use(newConnLimiter(maxWebSocketConnections).Middleware())

	registerSignIn(router, access)
	registerDevices(router, access)

	projectRoot := filepath.Dir(core.Root())
	h, err := startHub(access, projectRoot)
	if err != nil {
		return err
	}
	defer h.Close()

	// Create GraphQL server with explicit transports. A remote server refuses
	// the hub fields unless --allow-remote-agent says otherwise (see hubGate):
	// every agent, worktree, file-change and editor operation then fails with
	// the reason, and the UI learns from agentEnabled to hide the hub.
	es := graph.NewExecutableSchema(graph.Config{Resolvers: newServeResolver(access, h, projectRoot)})
	gqlHandler := handler.New(es)
	gqlHandler.SetErrorPresenter(presentGraphQLError)
	gqlHandler.AroundOperations(limitSubscriptions)
	gqlHandler.AroundOperations(func(ctx context.Context, next graphql.OperationHandler) graphql.ResponseHandler {
		return next(itemgraph.WithDeleteRun(ctx))
	})
	if gate := hubGate(access); gate != nil {
		gqlHandler.AroundFields(gate)
	}

	// Add transports in order (WebSocket first for upgrade handling)
	gqlHandler.AddTransport(transport.Websocket{
		KeepAlivePingInterval: 10 * time.Second,
		InitFunc:              withSubscriptionSlots,
		Implementation:        gqlWebsocketImplementation{checkOrigin: checker.CheckOriginFunc()},
	})
	gqlHandler.AddTransport(transport.Options{})
	gqlHandler.AddTransport(transport.GET{})
	gqlHandler.AddTransport(transport.POST{})

	// GraphQL API endpoint (handle all methods for WebSocket upgrade). Every
	// mutation of the web UI is a POST here, and it runs the hooks and gates
	// inside the request: without the exemption the write timeout cuts a
	// response for a write that is already committed.
	router.Any("/api/graphql", exemptWriteTimeout(), gin.WrapH(gqlHandler))

	// GraphQL Playground
	router.GET("/playground", gin.WrapH(playground.Handler("Lif GraphQL", access.graphqlEndpoint())))

	// Serve agent chat image attachments. Without the hub the route does not
	// exist, and no valid token reaches it.
	if access.agentEnabled() {
		router.GET("/api/attachments/:beanId/:filename", func(c *gin.Context) {
			itemID := c.Param("beanId")
			filename := c.Param("filename")
			path, err := h.agents.AttachmentPath(itemID, filename)
			if err != nil {
				c.Status(http.StatusBadRequest)
				return
			}
			if _, err := os.Stat(path); err != nil {
				c.Status(http.StatusNotFound)
				return
			}
			c.Header("Content-Disposition", "inline")
			c.Header("X-Content-Type-Options", "nosniff")
			c.File(path)
		})
	}

	// Terminal WebSocket endpoint. In files-only mode the route does not exist
	// and answers 404 like any other path under /api/.
	switch {
	case access.terminalEnabled():
		RegisterTerminalRoute(router, h.terminals, h.worktrees, checker.CheckOriginFunc(), filepath.Dir(core.Root()))
	case !access.filesOnly:
		registerTerminalDisabled(router)
	}

	// Serve the frontend SPA. A path under /api/ without a route is
	// no page of the UI: it answers 404 instead of index.html.
	spa := gin.WrapH(ui)
	router.NoRoute(func(c *gin.Context) {
		if strings.HasPrefix(c.Request.URL.Path, "/api/") {
			c.Status(http.StatusNotFound)
			return
		}
		spa(c)
	})

	// Create HTTP server
	server := newHTTPServer(ln.Addr().String(), router)
	server.TLSConfig = tlsConfig

	// Set up signal handling with context
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Channel to listen for server errors
	serverErr := make(chan error, 1)

	// The listener is already open: print what it exposes, then serve on it.
	interfaceAddrs, _ := net.InterfaceAddrs() // none: a listener on all interfaces is shown as localhost
	if line := uiStartupLine(opts.uiDir); line != "" {
		fmt.Println(line)
	}
	if access.filesOnly {
		for _, line := range ignoredWorktrees() {
			fmt.Println(line)
		}
	}
	for _, line := range access.startupLines(origins, interfaceAddrs) {
		fmt.Println(line)
	}
	if line := hookDispatch.Status(); line != "" {
		fmt.Println("[lif] " + line)
	}
	go func() {
		if tlsConfig != nil {
			serverErr <- server.ServeTLS(ln, "", "")
			return
		}
		serverErr <- server.Serve(ln)
	}()

	// Wait for shutdown signal or server error
	select {
	case err := <-serverErr:
		if err != http.ErrServerClosed {
			return fmt.Errorf("server error: %w", err)
		}
	case <-ctx.Done():
		fmt.Printf("\nShutting down...\n")

		// Hard deadline: if graceful shutdown takes too long, force exit.
		// This prevents zombie processes when cleanup hangs (e.g. a claude
		// process ignores SIGINT, or a WebSocket handler blocks).
		go func() {
			time.Sleep(10 * time.Second)
			fmt.Fprintf(os.Stderr, "Shutdown deadline exceeded, forcing exit\n")
			os.Exit(1)
		}()

		// Create context with timeout for graceful shutdown
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		if err := server.Shutdown(shutdownCtx); err != nil {
			fmt.Printf("Graceful shutdown timed out: %v\n", err)
			fmt.Println("Forcing exit...")
			server.Close() // Force close all connections
		}
		fmt.Println("Server stopped")
	}

	return nil
}

// newServeResolver builds the GraphQL resolver of the server. It gets only the
// managers a served field reads: the agent manager and the forge belong to the
// hub fields; the terminal fields (startRun, writeTerminalInput) read the
// worktree manager and the port allocator; no item field reads any of them.
func newServeResolver(access serveAccess, h *hub, projectRoot string) *graph.Resolver {
	resolver := &graph.Resolver{
		CoreResolver: newResolver(),
		TerminalMgr:  h.terminals,
		ProjectRoot:  projectRoot,
	}
	if access.agentEnabled() {
		resolver.AgentMgr = h.agents
		resolver.Forge = h.forge
	}
	if access.agentEnabled() || access.terminalEnabled() {
		resolver.WorktreeMgr = h.worktrees
		resolver.PortAlloc = h.ports
	}
	return resolver
}

// newWorktreeManager builds the worktree manager for the store at storeRoot.
// Item changes inside a worktree are looked up under the directory that
// carries the same name as the main store's directory.
func newWorktreeManager(c *config.Config, storeRoot, worktreeRoot string) *worktree.Manager {
	return worktree.NewManager(c.ConfigDir(), worktreeRoot, c.GetWorktreeBaseRef(), c.GetWorktreeSetup(),
		worktree.WithStoreDir(filepath.Base(storeRoot)),
		worktree.WithFetchTimeout(c.GetWorktreeFetchTimeout()),
	)
}

func RegisterServeCmd(root *cobra.Command) {
	serveCmd.Flags().StringVar(&serveHost, "host", "127.0.0.1", "Address to listen on; any address but a loopback one makes the server reachable from the network and requires the access token; \"tailscale\" listens on the Tailscale address of this machine")
	serveCmd.Flags().IntVarP(&servePort, "port", "p", config.DefaultServerPort, "Port to listen on")
	serveCmd.Flags().StringSliceVar(&corsOrigins, "cors-origin", nil, "Origins of web pages that may use the server besides its own UI (CORS, WebSocket, requests that change state). Default: none, only the server's own origin (the address it listens on). Port wildcards such as http://localhost:* let a page on any local port run mutations (project hooks) and open the terminal. * adds the CORS header for every origin and allows nothing else")
	serveCmd.Flags().BoolVar(&allowRemoteTerminal, "allow-remote-terminal", false, "Serve the terminal even when the server listens beyond loopback")
	serveCmd.Flags().BoolVar(&allowRemoteAgent, "allow-remote-agent", false, "Serve agent sessions, worktrees, file changes and the editor even when the server is reachable beyond this machine")
	serveCmd.Flags().StringVar(&servePublicURL, "public-url", "", "Public URL of this server behind a proxy, e.g. https://box.tailnet.ts.net/lif (implies --require-token)")
	serveCmd.Flags().BoolVar(&serveRequireToken, "require-token", false, "Require the access token even on loopback (use behind a proxy)")
	serveCmd.Flags().StringVar(&serveTokenFile, "token-file", "", "File that holds the access token, created with mode 0600 when missing, so the token survives restarts (alternative: the LIF_SERVE_TOKEN environment variable); used only when the server requires a token")
	serveCmd.Flags().StringVar(&serveTLSCert, "tls-cert", "", "Certificate file (PEM) to serve HTTPS; needs --tls-key")
	serveCmd.Flags().StringVar(&serveTLSKey, "tls-key", "", "Private key file (PEM) of --tls-cert")
	serveCmd.Flags().StringVar(&serveUIDir, "ui-dir", "", "Serve the web UI build in this directory instead of the embedded one; the build is read at start")
	root.AddCommand(serveCmd)
}

// workspaceEnvFunc returns the terminal environment function of a serve
// process: every workspace shell session and run session gets the workspace's
// port as LIF_WORKSPACE_PORT and, for user scripts of the former tool, as
// BEANS_WORKSPACE_PORT with the same value. Run sessions use
// "${workspaceId}__run" as session ID — the suffix is stripped so they share
// the same port as the workspace's shell session. A session of a workspace
// without an allocated port gets none.
func workspaceEnvFunc(portAlloc *portalloc.Allocator) terminal.EnvFunc {
	return func(sessionID string) []string {
		workspaceID := strings.TrimSuffix(sessionID, "__run")
		port, err := portAlloc.Get(workspaceID)
		if err != nil {
			return nil
		}
		return []string{
			fmt.Sprintf("%s=%d", config.WorkspacePortEnvVar, port),
			fmt.Sprintf("%s=%d", config.LegacyWorkspacePortEnvVar, port),
		}
	}
}

// itemAgentContext is the first-message context an item's agent session
// starts with: the worktree rules plus the item it works on.
func itemAgentContext(b *item.Item) string {
	var sb strings.Builder
	sb.WriteString("IMPORTANT: Do NOT use Claude Code's built-in worktree system (EnterWorktree tool). You are already working inside a lif-managed worktree.\n\n")
	sb.WriteString("CRITICAL — ASKING QUESTIONS:\nYou are running inside a web UI, NOT an interactive terminal. The user CANNOT see or respond to plain-text questions in your output. If you need to ask the user anything — confirmation, clarification, a choice between options — you MUST use the AskUserQuestion tool. Every single time. No exceptions. Plain-text questions will be silently ignored by the user because the UI does not surface them as interactive prompts. If you catch yourself writing a question mark at the end of a sentence directed at the user, STOP and use AskUserQuestion instead.\n\n")
	sb.WriteString("IMPORTANT: You MUST only create or modify files within this worktree directory. NEVER make changes to files in the main repository or any other worktree. All your file operations (reads are fine anywhere, but writes, edits, and deletions) must be scoped to your current working directory.\n\n")
	fmt.Fprintf(&sb, "You are working on item %s: %q\n", b.ID, b.Title)
	fmt.Fprintf(&sb, "Type: %s | Status: %s", b.Type, b.Status)
	if b.Priority != "" {
		fmt.Fprintf(&sb, " | Priority: %s", b.Priority)
	}
	sb.WriteString("\n")
	if b.Body != "" {
		fmt.Fprintf(&sb, "\nDescription:\n%s", b.Body)
	}
	return sb.String()
}

// centralPlanningPrompt is the system prompt of the central planning agent,
// which works in the main repository at root.
func centralPlanningPrompt(root string) string {
	return fmt.Sprintf("You are the central planning agent for the Lif project. Your working directory is the main repository at: %s\nNEVER merge pull requests. After creating a PR, stop and report the URL. Do not run `gh pr merge` or any equivalent.\nNEVER assume CI checks are absent. Checks take time to register after a push. If `gh pr checks` returns empty, it means checks haven't started yet, not that none are configured.", root)
}

// presentGraphQLError adds extensions.code to the errors of a write that a
// client has to tell apart: CONFLICT (ETag), POLICY_VIOLATION (a status
// policy or a gate), VALIDATION_ERROR and PARTIAL_WRITE (the write is done, a
// later step failed; "written" holds the new etag, none after a delete), the
// codes of `--json`. A gate block also names the hook, the item and the gate
// output.
func presentGraphQLError(ctx context.Context, err error) *gqlerror.Error {
	out := graphql.DefaultErrorPresenter(ctx, err)
	code := mutationErrorCode(err)
	var batch *itemgraph.BatchError
	isBatch := errors.As(err, &batch)
	if code == output.ErrFileError && !isBatch {
		return out
	}
	if out.Extensions == nil {
		out.Extensions = map[string]any{}
	}
	out.Extensions["code"] = code
	if isBatch {
		presentBatchError(out, batch)
	}
	// The mutation returns no item with an error, so the new etag travels here.
	var partial *itemcore.PartialWriteError
	if !isBatch && errors.As(err, &partial) && partial.Item != nil {
		out.Extensions["written"] = []map[string]any{{"id": partial.Item.ID, "etag": partial.Item.ETag()}}
	}
	var blocked *hooks.BlockedError
	if errors.As(err, &blocked) {
		out.Extensions["hook"] = blocked.Hook
		out.Extensions["itemId"] = blocked.ItemID
		out.Extensions["output"] = blocked.Output
	}
	return out
}

// presentBatchError adds what a client needs to recover from a failed
// updateItems: every failure with its code, what was written (with the new
// etags, for the next call) and what was skipped.
func presentBatchError(out *gqlerror.Error, e *itemgraph.BatchError) {
	failures := make([]map[string]any, len(e.Failures))
	for i, f := range e.Failures {
		failures[i] = map[string]any{"id": f.ID, "code": mutationErrorCode(f.Err), "message": f.Err.Error()}
		var taken *itemcore.NameTakenError
		if errors.As(f.Err, &taken) {
			failures[i]["takenPath"] = taken.Path
		}
	}
	written := make([]map[string]any, len(e.Written))
	for i, b := range e.Written {
		written[i] = map[string]any{"id": b.ID, "etag": b.ETag()}
	}
	skipped := e.Skipped
	if skipped == nil {
		skipped = []string{}
	}
	out.Extensions["failures"] = failures
	out.Extensions["written"] = written
	out.Extensions["skipped"] = skipped
}
