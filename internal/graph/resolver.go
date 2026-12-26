package graph

import (
	"context"
	"reflect"

	"github.com/rierek/lif/internal/agent"
	"github.com/rierek/lif/internal/gitutil"
	"github.com/rierek/lif/internal/portalloc"
	"github.com/rierek/lif/internal/terminal"
	"github.com/rierek/lif/internal/ui"
	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/forge"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/rierek/lif/pkg/views"
)

//go:generate go tool gqlgen generate

// CentralSessionID is the special session identifier for the central agent chat
// that runs in the project root (not a worktree).
const CentralSessionID = "__central__"

// RunSessionSuffix is appended to workspace IDs to form the terminal session ID
// for run command sessions (e.g., "worktree-abc__run").
const RunSessionSuffix = "__run"

// Resolver is the root resolver for the GraphQL schema.
// It embeds CoreResolver for item CRUD operations and adds UI-specific
// concerns (agents, worktrees, terminals, git operations).
type Resolver struct {
	*itemgraph.CoreResolver
	WorktreeMgr *worktree.Manager
	AgentMgr    *agent.Manager
	TerminalMgr *terminal.Manager
	PortAlloc   *portalloc.Allocator
	Forge       forge.Provider // git forge provider (GitHub, GitLab, etc.) — nil if not detected
	ProjectRoot string         // absolute path to the project root (parent of .beans)
}

// worktreeToModel converts an internal worktree to a GraphQL model.
// It takes an optional itemcore.Core to resolve ItemIDs into full Item objects.
// When computeGitStatus is true, it shells out to git to compute hasChanges and
// hasUnmergedCommits; otherwise these default to false to avoid expensive subprocess
// calls on hot paths like subscriptions.
func worktreeToModel(wt *worktree.Worktree, core *itemcore.Core, baseRef string, computeGitStatus bool) *model.Worktree {
	m := &model.Worktree{
		ID:     wt.ID,
		Branch: wt.Branch,
		Path:   wt.Path,
		Items:  []*item.Item{},
	}
	if computeGitStatus {
		m.HasChanges = gitutil.HasChanges(wt.Path)
		m.HasUnmergedCommits = gitutil.HasUnmergedCommits(wt.Path, baseRef)
		m.CommitsBehind = gitutil.CommitsBehind(wt.Path, baseRef)
		m.HasConflicts = gitutil.HasConflicts(wt.Path, baseRef)
	}
	if wt.Name != "" {
		m.Name = &wt.Name
	}
	if wt.Description != "" {
		m.Description = &wt.Description
	}
	if core != nil {
		core.RewatchWorktree(wt.Path) // listed again after it was gone
		for _, id := range wt.ItemIDs {
			if b, err := core.Get(id); err == nil {
				m.Items = append(m.Items, b)
			}
		}
	}
	// Map setup status
	switch wt.Setup {
	case worktree.SetupRunning:
		s := model.WorktreeSetupStatusRunning
		m.SetupStatus = &s
	case worktree.SetupDone:
		s := model.WorktreeSetupStatusDone
		m.SetupStatus = &s
	case worktree.SetupFailed:
		s := model.WorktreeSetupStatusFailed
		m.SetupStatus = &s
	}
	if wt.SetupError != "" {
		m.SetupError = &wt.SetupError
	}
	return m
}

// populatePRsBatch fetches PR data for multiple worktrees in a single batch query
// and sets the results on the corresponding models.
func populatePRsBatch(ctx context.Context, worktrees []*model.Worktree, forgeProvider forge.Provider, repoDir string) {
	if forgeProvider == nil || len(worktrees) == 0 {
		return
	}

	branches := make([]string, len(worktrees))
	for i, wt := range worktrees {
		branches[i] = wt.Branch
	}

	prs, err := forgeProvider.FindPRs(ctx, repoDir, branches)
	if err != nil {
		return
	}

	for _, wt := range worktrees {
		if pr, ok := prs[wt.Branch]; ok {
			wt.PullRequest = forgePRToModel(pr)
		}
	}
}

// forgePRToModel converts a forge PullRequest to a GraphQL model PullRequest.
func forgePRToModel(pr *forge.PullRequest) *model.PullRequest {
	return &model.PullRequest{
		Number:         pr.Number,
		Title:          pr.Title,
		State:          pr.State,
		URL:            pr.URL,
		IsDraft:        pr.IsDraft,
		CheckStatus:    string(pr.Checks),
		ReviewApproved: pr.ReviewApproved,
		Mergeable:      pr.Mergeable,
	}
}

// statusValues, typeValues and priorityValues map one merged config list to
// the API model in config order. Colours reach the client normalised, see
// ui.NormalizeColor; short, roadmap and the rest come from the config
// accessors, so the API cannot drift from what `lif` itself applies.
func statusValues(cfg *config.Config) []*model.ConfigValue {
	list := cfg.StatusList()
	out := make([]*model.ConfigValue, len(list))
	for i, s := range list {
		out[i] = &model.ConfigValue{
			Name:        s.Name,
			Color:       ui.NormalizeColor(s.Color),
			Archive:     new(s.Archive),
			Started:     s.Name == config.StatusInProgress,
			Short:       new(cfg.ShortOfStatus(s.Name)),
			Description: new(s.Description),
		}
		switch s.Name {
		case itemgraph.StatusCompleted:
			out[i].ClosedBy = new(model.CloseVerbComplete)
		case itemgraph.StatusScrapped:
			out[i].ClosedBy = new(model.CloseVerbScrap)
		}
	}
	return out
}

func typeValues(cfg *config.Config) []*model.ConfigValue {
	list := cfg.TypeList()
	out := make([]*model.ConfigValue, len(list))
	for i, t := range list {
		v := &model.ConfigValue{
			Name:        t.Name,
			Color:       ui.NormalizeColor(t.Color),
			Short:       new(cfg.ShortOf(t.Name)),
			Rank:        new(t.Rank),
			Emphasis:    new(t.Emphasis),
			Roadmap:     new(cfg.IsRoadmapType(t.Name)),
			Description: new(t.Description),
		}
		if t.Parents != nil {
			v.AllowedParents = append([]string{}, t.Parents...)
		}
		v.ChildTypes = []string{}
		for _, child := range list {
			if itemcore.IsValidParent(cfg, child.Name, t.Name) {
				v.ChildTypes = append(v.ChildTypes, child.Name)
			}
		}
		out[i] = v
	}
	return out
}

// setViews writes the views of the store. It lives here because the
// generated SetViews names its argument `views`, which hides the package.
func (r *Resolver) setViews(list []*views.View, home *string, ifMatch string) (*model.SavedViews, error) {
	next := make([]views.View, len(list))
	for i, v := range list {
		next[i] = *v
	}
	homeID := ""
	if home != nil {
		homeID = *home
	}
	set, err := views.Write(r.Core.Root(), next, homeID, ifMatch)
	if err != nil {
		return nil, err
	}
	return savedViewsModel(set), nil
}

func savedViewsModel(set views.Set) *model.SavedViews {
	out := &model.SavedViews{Views: make([]*views.View, len(set.Views)), Version: set.Version}
	for i := range set.Views {
		out.Views[i] = &set.Views[i]
	}
	if set.Home != "" {
		out.Home = &set.Home
	}
	return out
}

func priorityValues(cfg *config.Config) []*model.ConfigValue {
	list := cfg.PriorityList()
	out := make([]*model.ConfigValue, len(list))
	for i, p := range list {
		out[i] = &model.ConfigValue{Name: p.Name, Color: ui.NormalizeColor(p.Color), Symbol: new(p.Symbol)}
	}
	return out
}

// equalCount compares two counts; nil is a filter that cannot be answered.
func equalCount(a, b *int) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// live serves a subscription over a derived value: what read returns now, then
// every new value a store change produces. Batches that are already waiting are
// answered by one read, and a value equal to the last one is not sent.
func live[T any](ctx context.Context, core *itemcore.Core, read func() T) <-chan T {
	// Subscribe before the first read so no change between the two is lost.
	eventCh, unsubscribe := core.Subscribe()
	last := read()
	out := make(chan T, 4)
	go func() {
		// The channel closes last: a closed channel has left the core.
		defer close(out)
		defer unsubscribe()
		for value := last; ; {
			select {
			case out <- value:
			case <-ctx.Done():
				return
			}
			for {
				select {
				case <-ctx.Done():
					return
				case _, ok := <-eventCh:
					if !ok {
						return
					}
				}
				for len(eventCh) > 0 {
					<-eventCh
				}
				if value = read(); !reflect.DeepEqual(value, last) {
					break
				}
			}
			last = value
		}
	}()
	return out
}
