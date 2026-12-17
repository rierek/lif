package graph

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/99designs/gqlgen/graphql"
	"github.com/99designs/gqlgen/graphql/executor"

	"github.com/rierek/lif/internal/agent"
)

const testHubReason = "agent hub is off: test reason"

// hubExec returns an executor of the schema with HubGate. The resolver holds a
// real agent manager: a refusal must come from the gate, not from a nil
// manager.
func hubExec(t *testing.T, terminalIsHub bool) (*executor.Executor, *Resolver, graphql.ExecutableSchema) {
	t.Helper()
	r, _ := setupTestResolver(t)
	r.AgentMgr = agent.NewManager("", nil)
	es := NewExecutableSchema(Config{Resolvers: r})
	exec := executor.New(es)
	exec.AroundFields(HubGate(testHubReason, terminalIsHub))
	return exec, r, es
}

// run executes one operation and returns its first response.
func run(t *testing.T, exec *executor.Executor, query string) *graphql.Response {
	t.Helper()
	ctx := graphql.StartOperationTrace(context.Background())
	opCtx, errs := exec.CreateOperationContext(ctx, &graphql.RawParams{Query: query})
	if errs != nil {
		t.Fatalf("bad operation %q: %v", query, errs)
	}
	ctx = graphql.WithOperationContext(ctx, opCtx)
	h, ctx := exec.DispatchOperation(ctx, opCtx)
	return h(ctx)
}

func TestHubGateRefusesHubMutationsAndSubscriptions(t *testing.T) {
	exec, r, _ := hubExec(t, true)
	ops := []string{
		`mutation { createWorktree(name: "x") { id } }`,
		`mutation { removeWorktree(id: "x") }`,
		`mutation { openInEditor(workspaceId: "x") }`,
		`mutation { discardFileChange(filePath: "a", staged: false) }`,
		`mutation { startRun(workspaceId: "x") }`,
		`mutation { stopRun(workspaceId: "x") }`,
		`mutation { writeTerminalInput(sessionId: "x", data: "ls") }`,
		`mutation { sendAgentMessage(itemId: "x", message: "hi") }`,
		`mutation { stopAgent(itemId: "x") }`,
		`mutation { setAgentPlanMode(itemId: "x", planMode: true) }`,
		`mutation { setAgentActMode(itemId: "x", actMode: true) }`,
		`mutation { setAgentEffort(itemId: "x", effort: "high") }`,
		`mutation { setAgentPendingInteraction(itemId: "x", type: EXIT_PLAN) }`,
		`mutation { clearAgentSession(itemId: "x") }`,
		`mutation { executeAgentAction(itemId: "x", actionId: "commit") }`,
		`subscription { worktreesChanged { id } }`,
		`subscription { agentSessionChanged(itemId: "x") { itemId } }`,
		`subscription { activeAgentStatuses { itemId } }`,
		`subscription { workspaceStatuses { id } }`,
	}
	for _, op := range ops {
		resp := run(t, exec, op)
		if len(resp.Errors) != 1 || resp.Errors[0].Message != testHubReason {
			t.Errorf("%s: errors = %v, want %q", op, resp.Errors, testHubReason)
		}
	}
	if s := r.AgentMgr.GetSession("x"); s != nil {
		t.Errorf("a refused sendAgentMessage reached the agent manager: %+v", s)
	}
}

func TestHubGateQueriesAnswerEmpty(t *testing.T) {
	exec, _, _ := hubExec(t, true)
	resp := run(t, exec, `{
		agentEnabled worktrees { id } agentSession(itemId: "x") { itemId }
		fileChanges { path } allFileChanges { path } fileDiff(filePath: "a", staged: false) allFileDiff(filePath: "a")
		branchStatus { commitsBehind hasConflicts } agentActions(itemId: "x") { id } listFiles(prefix: "") { path }
		workspacePort(workspaceId: "x") isRunning(workspaceId: "x")
	}`)
	if len(resp.Errors) > 0 {
		t.Fatalf("errors: %v", resp.Errors)
	}
	const want = `{"agentEnabled":false,"worktrees":[],"agentSession":null,"fileChanges":[],"allFileChanges":[],` +
		`"fileDiff":"","allFileDiff":"","branchStatus":{"commitsBehind":0,"hasConflicts":false},"agentActions":[],` +
		`"listFiles":[],"workspacePort":0,"isRunning":false}`
	if got := string(resp.Data); got != want {
		t.Errorf("data = %s\nwant   %s", got, want)
	}
}

func TestHubGateKeepsItemFeatures(t *testing.T) {
	exec, _, _ := hubExec(t, true)
	resp := run(t, exec, `mutation { createItem(input: {title: "Plan"}) { id title } }`)
	if len(resp.Errors) > 0 {
		t.Fatalf("createItem: %v", resp.Errors)
	}
	var created struct{ CreateItem struct{ ID, Title string } }
	if err := json.Unmarshal(resp.Data, &created); err != nil {
		t.Fatal(err)
	}
	resp = run(t, exec, `{ items { id title } projectName statuses { name } }`)
	if len(resp.Errors) > 0 || !json.Valid(resp.Data) {
		t.Fatalf("items: %v", resp.Errors)
	}
	var got struct{ Items []struct{ ID, Title string } }
	if err := json.Unmarshal(resp.Data, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Items) != 1 || got.Items[0].ID != created.CreateItem.ID {
		t.Errorf("items = %+v, want the created item %s", got.Items, created.CreateItem.ID)
	}
	resp = run(t, exec, `mutation { deleteItem(id: "`+created.CreateItem.ID+`") }`)
	if len(resp.Errors) > 0 {
		t.Fatalf("deleteItem: %v", resp.Errors)
	}
}

// TestHubGateLeavesIntrospectionToItself: __schema and __type are no hub
// fields. The server has introspection off, and a gated server says so instead
// of naming the hub.
func TestHubGateLeavesIntrospectionToItself(t *testing.T) {
	exec, _, _ := hubExec(t, true)
	for _, op := range []string{`{ __schema { queryType { name } } }`, `{ __type(name: "Item") { name } }`} {
		resp := run(t, exec, op)
		if len(resp.Errors) != 1 || resp.Errors[0].Message != "introspection disabled" {
			t.Errorf("%s: errors = %v, want \"introspection disabled\"", op, resp.Errors)
		}
	}
}

// TestHubGateRefusesUnclassifiedRootFields pins the fail-closed default: a root
// field without an entry in rootFieldClasses is refused like a hub field.
func TestHubGateRefusesUnclassifiedRootFields(t *testing.T) {
	exec, _, _ := hubExec(t, true)
	for _, key := range []string{"Mutation.createItem", "Query.items"} {
		class, ok := rootFieldClasses[key]
		if !ok {
			t.Fatalf("%s is not in rootFieldClasses", key)
		}
		delete(rootFieldClasses, key)
		t.Cleanup(func() { rootFieldClasses[key] = class })
	}
	for _, op := range []string{`mutation { createItem(input: {title: "Plan"}) { id } }`, `{ items { id } }`} {
		resp := run(t, exec, op)
		if len(resp.Errors) != 1 || resp.Errors[0].Message != testHubReason {
			t.Errorf("%s: errors = %v, want %q", op, resp.Errors, testHubReason)
		}
	}
}

// TestHubGateTerminalFieldsFollowTheTerminalSwitch: with terminalIsHub unset
// the gate leaves the terminal mutations to their own resolvers (a remote
// server serves them on --allow-remote-terminal) and still refuses the rest.
func TestHubGateTerminalFieldsFollowTheTerminalSwitch(t *testing.T) {
	exec, _, _ := hubExec(t, false)
	for _, op := range []string{
		`mutation { startRun(workspaceId: "x") }`,
		`mutation { stopRun(workspaceId: "x") }`,
		`mutation { writeTerminalInput(sessionId: "x", data: "ls") }`,
	} {
		resp := run(t, exec, op)
		for _, e := range resp.Errors {
			if e.Message == testHubReason {
				t.Errorf("%s: refused by the gate, want it to reach the resolver", op)
			}
		}
	}
	resp := run(t, exec, `mutation { createWorktree(name: "x") { id } }`)
	if len(resp.Errors) != 1 || resp.Errors[0].Message != testHubReason {
		t.Errorf("createWorktree: errors = %v, want %q", resp.Errors, testHubReason)
	}
}

// TestHubEveryRootFieldHasAClass fails when a root field of the schema has no
// class in rootFieldClasses, so a new hub operation cannot stay callable by
// accident. It also fails for a class entry or an empty answer without a field.
func TestHubEveryRootFieldHasAClass(t *testing.T) {
	_, _, es := hubExec(t, true)
	seen := map[string]bool{}
	for _, object := range []string{"Query", "Mutation", "Subscription"} {
		for _, f := range es.Schema().Types[object].Fields {
			if strings.HasPrefix(f.Name, "__") {
				continue
			}
			key := object + "." + f.Name
			seen[key] = true
			class, ok := rootFieldClasses[key]
			if !ok {
				t.Errorf("root field %s has no class: add it to rootFieldClasses as item, terminal or hub", key)
				continue
			}
			_, hasEmpty := hubQueryEmpty[f.Name]
			if want := object == "Query" && class == hubField; hasEmpty != want {
				t.Errorf("root field %s: empty answer present = %v, want %v", key, hasEmpty, want)
			}
			if class == terminalField && object != "Mutation" {
				t.Errorf("root field %s: only mutations are terminal fields", key)
			}
		}
	}
	for key := range rootFieldClasses {
		if !seen[key] {
			t.Errorf("rootFieldClasses lists %s, which is not a root field of the schema", key)
		}
	}
}

// TestHubGateKeepsItemIDQueries: itemIds and itemIdsChanged are item fields
// like items and itemChanged; the hub gate passes them in files-only mode.
func TestHubGateKeepsItemIDQueries(t *testing.T) {
	exec, _, _ := hubExec(t, true)
	if resp := run(t, exec, `mutation { createItem(input: {title: "Plan"}) { id } }`); len(resp.Errors) > 0 {
		t.Fatalf("createItem: %v", resp.Errors)
	}
	resp := run(t, exec, `{ itemIds }`)
	if len(resp.Errors) > 0 {
		t.Fatalf("itemIds: %v", resp.Errors)
	}
	var got struct{ ItemIds []string }
	if err := json.Unmarshal(resp.Data, &got); err != nil || len(got.ItemIds) != 1 {
		t.Fatalf("itemIds = %s (%v), want one ID", resp.Data, err)
	}
	resp = run(t, exec, `subscription { itemIdsChanged }`)
	if len(resp.Errors) > 0 {
		t.Fatalf("itemIdsChanged: %v", resp.Errors)
	}
	var first struct{ ItemIdsChanged []string }
	if err := json.Unmarshal(resp.Data, &first); err != nil || len(first.ItemIdsChanged) != 1 {
		t.Fatalf("first itemIdsChanged payload = %s (%v), want the one ID", resp.Data, err)
	}
}
