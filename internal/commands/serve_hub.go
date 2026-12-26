package commands

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/99designs/gqlgen/graphql"

	"github.com/rierek/lif/internal/agent"
	"github.com/rierek/lif/internal/gitutil"
	"github.com/rierek/lif/internal/graph"
	"github.com/rierek/lif/internal/portalloc"
	"github.com/rierek/lif/internal/terminal"
	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/forge"
)

// hub is everything lif-serve runs besides item-file handling: workspaces (git
// worktrees), agent sessions, terminal sessions and port allocation.
type hub struct {
	worktrees *worktree.Manager
	agents    *agent.Manager
	terminals *terminal.Manager // nil when the terminal is not enabled
	ports     *portalloc.Allocator
	forge     forge.Provider
}

// Close stops the sessions the hub started, agents first.
func (h *hub) Close() {
	if h.agents == nil {
		return // files-only mode: nothing was started
	}
	h.agents.Shutdown()
	if h.terminals != nil {
		h.terminals.Shutdown()
	}
}

// remoteHubReason is the error of every hub mutation and subscription on a
// remote server that does not run with --allow-remote-agent.
const remoteHubReason = "agent hub is off: the server is reachable from the network; start lif-serve with --allow-remote-agent to serve agent sessions, worktrees, file changes and the editor"

// hubOnHint names the lines of the config file that turn the hub on. The server
// reads the file at start only, so it names the restart too.
const hubOnHint = `to turn the hub on, set "enabled: true" under "agent:" in the config file and restart lif-serve`

// filesOnlyReason is the error of every hub mutation and subscription in
// files-only mode.
const filesOnlyReason = "agent hub is off: lif-serve runs in files-only mode (agent.enabled is not true); agent sessions, worktrees, file changes, the terminal and the editor are not served; " + hubOnHint

// hubGate returns the GraphQL field middleware that refuses the hub fields of
// a server that does not serve the hub, or nil when it serves them. In
// files-only mode every hub field is refused, the terminal ones included. A
// remote server serves the hub only with --allow-remote-agent, and its
// terminal fields follow --allow-remote-terminal on their own.
func hubGate(access serveAccess) graphql.FieldMiddleware {
	switch {
	case access.filesOnly:
		return graph.HubGate(filesOnlyReason, true)
	case access.agentEnabled():
		return nil
	}
	return graph.HubGate(remoteHubReason, false)
}

// resolveWorktreeRoot is the directory the worktrees of this project live in. It is
// not created here.
func resolveWorktreeRoot() (string, error) {
	// Resolve worktree root directory (default: ~/.lif/worktrees/<project>/, or
	// ~/.beans/worktrees/<project>/ when that legacy root exists)
	projectName := cfg.GetProjectName()
	if projectName == "" {
		projectName = filepath.Base(cfg.ConfigDir())
	}
	root, _, err := cfg.ResolveWorktreePath(projectName)
	if err != nil {
		return "", fmt.Errorf("failed to resolve worktree path: %w", err)
	}
	return root, nil
}

// ignoredWorktrees names the worktrees of the project that files-only mode
// leaves alone, one line each. It reads the worktrees from git and creates
// nothing.
func ignoredWorktrees() []string {
	root, err := resolveWorktreeRoot()
	if err != nil {
		return nil
	}
	wts, err := newWorktreeManager(cfg, core.Root(), root).List()
	if err != nil {
		return nil
	}
	lines := make([]string, 0, len(wts))
	for _, wt := range wts {
		lines = append(lines, fmt.Sprintf("[lif] Worktree %s (%s) is ignored: files-only mode, item edits go to the main store", wt.ID, wt.Path))
	}
	return lines
}

// startHub builds the managers of the hub for the core's store. projectRoot is
// the directory above the store. In files-only mode it builds nothing: no
// worktree directory, no watcher on worktree items, no managers.
func startHub(access serveAccess, projectRoot string) (*hub, error) {
	if access.filesOnly {
		return &hub{}, nil
	}
	worktreeRoot, err := resolveWorktreeRoot()
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(worktreeRoot, 0755); err != nil {
		return nil, fmt.Errorf("failed to create worktree directory %s: %w", worktreeRoot, err)
	}
	log.Printf("[lif] worktrees directory: %s", worktreeRoot)

	// Warn if old in-repo worktrees directory exists
	oldWorktreeDir := filepath.Join(core.Root(), ".worktrees")
	if entries, err := os.ReadDir(oldWorktreeDir); err == nil && len(entries) > 0 {
		log.Printf("[lif] WARNING: found old worktrees in %s — worktrees are now created in %s. You may want to recreate existing worktrees and remove the old directory.", oldWorktreeDir, worktreeRoot)
	}

	wtManager := newWorktreeManager(cfg, core.Root(), worktreeRoot)

	// Watch existing worktrees for item changes
	if existingWTs, err := wtManager.List(); err == nil {
		for _, wt := range existingWTs {
			if err := core.WatchWorktreeItems(wt.Path); err != nil {
				fmt.Printf("[lif] warning: failed to watch worktree %s: %v\n", wt.ID, err)
			}
		}
	}

	// Create workspace port allocator and allocate port for central workspace
	portAlloc := portalloc.NewDefault()
	portAlloc.Allocate(graph.CentralSessionID)

	// Restore persisted ports for existing worktrees (or allocate new ones)
	if existingWTs, err := wtManager.List(); err == nil {
		for _, wt := range existingWTs {
			var port int
			if savedPort := wtManager.GetPort(wt.ID); savedPort > 0 {
				port = portAlloc.AllocateSpecific(wt.ID, savedPort)
			} else {
				port = portAlloc.Allocate(wt.ID)
			}
			// Persist the port (writes back the actual port, which may differ
			// from the saved one if there was a conflict).
			if err := wtManager.SavePort(wt.ID, port); err != nil {
				log.Printf("[lif] warning: failed to save port for %s: %v", wt.ID, err)
			}
		}
	}

	// Create terminal session manager with workspace port injection. Left nil
	// when the terminal is disabled: the GraphQL terminal and run operations
	// then fail with "terminal support not available", as in `lif graphql`.
	var termMgr *terminal.Manager
	if access.terminalEnabled() {
		termMgr = terminal.NewManager(workspaceEnvFunc(portAlloc))
	}

	// Create agent session manager (with conversation persistence)
	agentMgr := agent.NewManager(core.Root(), func(itemID string) string {
		// Central/planning agent gets a planning-focused prompt
		if itemID == graph.CentralSessionID {
			return centralAgentPrompt
		}

		// Item-specific agents get context about the item they're working on
		b, err := core.Get(itemID)
		if err != nil {
			return ""
		}
		return itemAgentContext(b)
	}, agent.DefaultMode(cfg.GetDefaultMode()))
	if effort := cfg.GetDefaultEffort(); config.IsValidEffortLevel(effort) {
		agentMgr.SetDefaultEffort(agent.EffortLevel(effort))
	}

	// Inject a system prompt that tells the agent which worktree/directory it's in.
	// This is separate from context (which goes in the first user message) because
	// the system prompt persists across --resume, ensuring the agent always knows
	// its workspace identity.
	agentMgr.SetSystemPromptProvider(func(itemID string) string {
		if itemID == graph.CentralSessionID {
			return centralPlanningPrompt(filepath.Dir(core.Root()))
		}
		wtPath := wtManager.WorktreePath(itemID)
		if wtPath == "" {
			return ""
		}
		return fmt.Sprintf("You are a workspace agent working in a git worktree. Your worktree ID is %q and your working directory is: %s\nAll file modifications MUST be within this directory. NEVER modify files in the main repository or other worktrees.\nNEVER force-push to main. NEVER push to origin/main. The Integrate action is local-only.\nNEVER merge pull requests. After creating a PR, stop and report the URL. Do not run `gh pr merge` or any equivalent.\nNEVER assume CI checks are absent. Checks take time to register after a push. If `gh pr checks` returns empty, it means checks haven't started yet, not that none are configured.", itemID, wtPath)
	})

	// Post an info message to the workspace's agent chat when setup finishes.
	wtManager.SetOnSetupDone(func(worktreeID string, success bool, output string) {
		if success {
			agentMgr.AddInfoMessage(worktreeID, "Workspace setup completed successfully.")
		} else {
			agentMgr.AddInfoMessage(worktreeID, fmt.Sprintf("Workspace setup failed:\n```\n%s\n```", output))
		}
	})

	// Auto-generate workspace descriptions when the first user message is sent.
	// Runs a cheap Claude call (Haiku) in the background to summarize what
	// the workspace is doing, then stores it as worktree metadata.
	agentMgr.SetOnFirstUserMessage(func(itemID string, message string) {
		// Only generate for worktree agents, not central
		if itemID == graph.CentralSessionID {
			return
		}
		// Only if this worktree exists and doesn't already have a description
		if wts, err := wtManager.List(); err == nil {
			for _, wt := range wts {
				if wt.ID == itemID && wt.Description == "" {
					desc := agent.GenerateDescription(message)
					if desc != "" {
						if err := wtManager.UpdateDescription(itemID, desc); err != nil {
							log.Printf("[lif] failed to save workspace description for %s: %v", itemID, err)
						} else {
							log.Printf("[lif] generated workspace description for %s: %q", itemID, desc)
						}
					}
					break
				}
			}
		}
	})

	// Update workspace activity timestamp when an agent completes a turn,
	// so the sidebar sorts workspaces by most recently active.
	agentMgr.SetOnTurnComplete(func(itemID string) {
		if itemID == graph.CentralSessionID || wtManager == nil {
			return
		}
		if err := wtManager.TouchLastActive(itemID); err != nil {
			log.Printf("[lif] failed to update last_active_at for %s: %v", itemID, err)
		}
	})

	// When item files change in a worktree, also notify the worktree manager
	// so the worktree subscription re-emits with updated detected item IDs.
	if wtManager != nil {
		core.SetOnWorktreeItemsChanged(wtManager.Notify)
	}

	// Detect git forge (GitHub, GitLab, etc.) for PR integration
	forgeProvider := forge.Detect(projectRoot)
	if forgeProvider != nil {
		fmt.Printf("[lif] detected forge: %s (using %s CLI)\n", forgeProvider.Name(), forgeProvider.CLIName())
	}

	// Provide workspace context (PR status, git state) for quick reply generation.
	agentMgr.SetQuickReplyContext(func(itemID string) string {
		if itemID == graph.CentralSessionID || wtManager == nil {
			return ""
		}
		var branch, wtPath string
		if wts, err := wtManager.List(); err == nil {
			for _, wt := range wts {
				if wt.ID == itemID {
					branch = wt.Branch
					wtPath = wt.Path
					break
				}
			}
		}
		if wtPath == "" {
			return ""
		}

		var lines []string
		if branch != "" {
			lines = append(lines, fmt.Sprintf("Branch: %s", branch))
		}
		if gitutil.HasChanges(wtPath) {
			lines = append(lines, "Has uncommitted changes: yes")
		}
		if gitutil.HasUnmergedCommits(wtPath, wtManager.BaseRef()) {
			lines = append(lines, "Has commits not yet merged to base branch: yes")
		}
		if gitutil.HasUnpushedCommits(wtPath) {
			lines = append(lines, "Has unpushed commits: yes")
		}
		if gitutil.HasConflicts(wtPath, wtManager.BaseRef()) {
			lines = append(lines, "Has conflicts with base branch: yes")
		}
		if forgeProvider != nil && branch != "" {
			if pr, _ := forgeProvider.FindPR(context.Background(), projectRoot, branch); pr != nil {
				state := pr.State
				if pr.IsDraft {
					state = "draft"
				}
				lines = append(lines, fmt.Sprintf("Pull request: #%d (%s)", pr.Number, state))
				if pr.Checks != "" {
					lines = append(lines, fmt.Sprintf("CI checks: %s", pr.Checks))
				}
				if pr.ReviewApproved {
					lines = append(lines, "Review: approved")
				}
			} else {
				lines = append(lines, "Pull request: none")
			}
		}
		return strings.Join(lines, "\n")
	})
	return &hub{worktrees: wtManager, agents: agentMgr, terminals: termMgr, ports: portAlloc, forge: forgeProvider}, nil
}
