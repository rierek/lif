package graph

import (
	"context"
	"errors"
	"strings"

	"github.com/99designs/gqlgen/graphql"

	"github.com/rierek/lif/pkg/itemgraph/model"
)

// fieldClass says which switch decides whether a root field of the schema is
// served.
type fieldClass int

const (
	// itemField is part of item handling and always served.
	itemField fieldClass = iota
	// terminalField runs a shell: it stays on the terminal switch
	// (--allow-remote-terminal) and is a hub field in files-only mode.
	terminalField
	// hubField belongs to the hub (worktrees, file changes, editor, agent
	// sessions) and follows the hub switch.
	hubField
)

// rootFieldClasses classifies every root field of the schema, keyed
// "Object.field". A field that is missing here fails TestHubEveryRootFieldHasAClass,
// and the gate treats it as a hub field, so a new hub operation never stays
// callable by accident.
var rootFieldClasses = map[string]fieldClass{
	"Query.item":                  itemField,
	"Query.items":                 itemField,
	"Query.itemIds":               itemField,
	"Query.trashedItems":          itemField,
	"Query.copyText":              itemField,
	"Query.waves":                 itemField,
	"Query.progress":              itemField,
	"Query.integrity":             itemField,
	"Query.extraKeys":             itemField,
	"Query.hasDirtyItems":         itemField,
	"Query.projectName":           itemField,
	"Query.mainBranch":            itemField,
	"Query.worktreeBaseRef":       itemField,
	"Query.worktreeRunCommand":    itemField,
	"Query.worktreeIntegrateMode": itemField,
	"Query.theme":                 itemField,
	"Query.statuses":              itemField,
	"Query.types":                 itemField,
	"Query.priorities":            itemField,
	"Query.createDefaults":        itemField,
	"Query.idPrefixes":            itemField,
	"Query.views":                 itemField,
	"Query.agentEnabled":          hubField,
	"Query.worktrees":             hubField,
	"Query.agentSession":          hubField,
	"Query.fileChanges":           hubField,
	"Query.allFileChanges":        hubField,
	"Query.fileDiff":              hubField,
	"Query.allFileDiff":           hubField,
	"Query.branchStatus":          hubField,
	"Query.agentActions":          hubField,
	"Query.listFiles":             hubField,
	"Query.workspacePort":         hubField,
	"Query.isRunning":             hubField,

	"Mutation.createItem":                 itemField,
	"Mutation.updateItem":                 itemField,
	"Mutation.updateItems":                itemField,
	"Mutation.placeItem":                  itemField,
	"Mutation.deleteItem":                 itemField,
	"Mutation.restoreItem":                itemField,
	"Mutation.emptyTrash":                 itemField,
	"Mutation.completeItem":               itemField,
	"Mutation.scrapItem":                  itemField,
	"Mutation.setParent":                  itemField,
	"Mutation.addBlocking":                itemField,
	"Mutation.removeBlocking":             itemField,
	"Mutation.addBlockedBy":               itemField,
	"Mutation.removeBlockedBy":            itemField,
	"Mutation.archiveItem":                itemField,
	"Mutation.saveDirtyItems":             itemField,
	"Mutation.saveItem":                   itemField,
	"Mutation.setViews":                   itemField,
	"Mutation.startRun":                   terminalField,
	"Mutation.stopRun":                    terminalField,
	"Mutation.writeTerminalInput":         terminalField,
	"Mutation.createWorktree":             hubField,
	"Mutation.removeWorktree":             hubField,
	"Mutation.openInEditor":               hubField,
	"Mutation.discardFileChange":          hubField,
	"Mutation.sendAgentMessage":           hubField,
	"Mutation.stopAgent":                  hubField,
	"Mutation.setAgentPlanMode":           hubField,
	"Mutation.setAgentActMode":            hubField,
	"Mutation.setAgentEffort":             hubField,
	"Mutation.setAgentPendingInteraction": hubField,
	"Mutation.clearAgentSession":          hubField,
	"Mutation.executeAgentAction":         hubField,

	"Subscription.itemChanged":         itemField,
	"Subscription.itemIdsChanged":      itemField,
	"Subscription.itemCountsChanged":   itemField,
	"Subscription.progressChanged":     itemField,
	"Subscription.integrityChanged":    itemField,
	"Subscription.worktreesChanged":    hubField,
	"Subscription.agentSessionChanged": hubField,
	"Subscription.activeAgentStatuses": hubField,
	"Subscription.workspaceStatuses":   hubField,
}

// hubQueryEmpty is the answer of each hub query while the hub is off.
var hubQueryEmpty = map[string]any{
	"agentEnabled":   false,
	"worktrees":      []*model.Worktree{},
	"agentSession":   (*model.AgentSession)(nil),
	"fileChanges":    []*model.FileChange{},
	"allFileChanges": []*model.FileChange{},
	"fileDiff":       "",
	"allFileDiff":    "",
	"branchStatus":   &model.BranchStatus{},
	"agentActions":   []*model.AgentAction{},
	"listFiles":      []*model.FileEntry{},
	"workspacePort":  0,
	"isRunning":      false,
}

// HubGate is the field middleware of a server that keeps the hub off: before
// any resolver runs, a hub query answers its empty value, and a hub mutation
// or subscription fails with the reason. The resolvers stay as they are.
//
// The terminal fields (startRun, stopRun, writeTerminalInput) are refused only
// when terminalIsHub is set: a remote server serves them on
// --allow-remote-terminal alone, a files-only server never.
func HubGate(reason string, terminalIsHub bool) graphql.FieldMiddleware {
	refusal := errors.New(reason)
	return func(ctx context.Context, next graphql.Resolver) (any, error) {
		fc := graphql.GetFieldContext(ctx)
		if fc == nil {
			return next(ctx)
		}
		switch fc.Object {
		case "Query", "Mutation", "Subscription":
		default:
			return next(ctx)
		}
		if strings.HasPrefix(fc.Field.Name, "__") {
			return next(ctx) // __schema and __type: introspection answers for itself
		}
		class, known := rootFieldClasses[fc.Object+"."+fc.Field.Name]
		if !known {
			class = hubField
		}
		switch {
		case class == itemField, class == terminalField && !terminalIsHub:
			return next(ctx)
		case fc.Object == "Query":
			if v, ok := hubQueryEmpty[fc.Field.Name]; ok {
				return v, nil
			}
		}
		return nil, refusal
	}
}
