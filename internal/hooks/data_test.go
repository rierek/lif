package hooks

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

func TestD01_EnvAndArgsCarryBeforeAndAfterState(t *testing.T) {
	p := newProj(t, tasksOf(task("t",
		pick(`printf '%s %s>%s %s>%s [%s] %s' "$LIF_ITEM_ID" "$LIF_PREV_STATUS" "$LIF_STATUS" "$LIF_PREV_PARENT" "$LIF_PARENT" "$LIF_CHANGED" "$1"`,
			`[Console]::Out.Write("$env:LIF_ITEM_ID $env:LIF_PREV_STATUS>$env:LIF_STATUS $env:LIF_PREV_PARENT>$env:LIF_PARENT [$env:LIF_CHANGED] $($args[0])")`)))+
		hooksOf(hook("h", "event: [updated]", "run: t", "args: [prev_type]")))
	p.allow()
	prev := &item.Item{ID: "beans-x1", Status: "todo", Type: "task", Parent: "m1"}
	next := &item.Item{ID: "beans-x1", Status: "in-progress", Type: "feature", Parent: "m2"}

	if !p.d.Fire(upd(prev, next, "status", "type", "parent")) {
		t.Fatal("Fire reported no run")
	}
	if got, want := p.warn.String(), "[h] beans-x1 todo>in-progress m1>m2 [status type parent] task\n"; got != want {
		t.Errorf("task output = %q, want %q", got, want)
	}
}

func TestD02_ExtraKeyReachesArgsAndEnvBeforeAndAfter(t *testing.T) {
	p := newProj(t, tasksOf(task("t",
		pick(`printf '%s|%s|%s|%s' "$1" "$2" "$LIF_FIELD_TARGET_ENTRY" "$LIF_PREV_FIELD_TARGET_ENTRY"`,
			`[Console]::Out.Write("$($args[0])|$($args[1])|$env:LIF_FIELD_TARGET_ENTRY|$env:LIF_PREV_FIELD_TARGET_ENTRY")`)))+
		hooksOf(hook("h", "event: [updated]", "run: t", "args: [target_entry, prev_target_entry]")))
	p.allow()
	prev, next := it("todo"), it("todo")
	prev.Extra = map[string]any{"target_entry": ""}
	next.Extra = map[string]any{"target_entry": "docs/R.md"}

	if !p.d.Fire(upd(prev, next, "target_entry")) {
		t.Fatal("Fire reported no run")
	}
	if got, want := p.warn.String(), "[h] docs/R.md||docs/R.md|\n"; got != want {
		t.Errorf("task output = %q, want %q", got, want)
	}
}

func TestD03_ExtraValuesAreFormattedByKind(t *testing.T) {
	p := newProj(t, tasksOf(task("t",
		pick(`printf '%s|%s|%s|%s|%s' "$1" "$2" "$3" "$4" "$LIF_FIELD_MY_KEY"`,
			`[Console]::Out.Write("$($args[0])|$($args[1])|$($args[2])|$($args[3])|$env:LIF_FIELD_MY_KEY")`)))+
		hooksOf(hook("h", "event: [updated]", "run: t", "args: [n, ok, list, m]")))
	p.allow()
	next := it("todo")
	next.Extra = map[string]any{
		"n":      3,
		"ok":     true,
		"list":   []any{"a", "b"},
		"m":      map[string]any{"k": "v"},
		"my-key": "z",
	}

	if !p.d.Fire(upd(it("todo"), next, "list", "m", "my-key", "n", "ok")) {
		t.Fatal("Fire reported no run")
	}
	if got, want := p.warn.String(), "[h] "+`3|true|a b|{"k":"v"}|z`+"\n"; got != want {
		t.Errorf("task output = %q, want %q", got, want)
	}
}

func TestD04_EnvNamesHookStageAndEvent(t *testing.T) {
	script := pick(`printf '%s %s %s %s' "$LIF_HOOK" "$LIF_STAGE" "$LIF_EVENT" "$LIF_TAGS"`,
		`[Console]::Out.Write("$env:LIF_HOOK $env:LIF_STAGE $env:LIF_EVENT $env:LIF_TAGS")`)
	prev, next := it("todo"), it("todo", "a", "b")
	m := upd(prev, next, "tags")

	t.Run("after hook output goes to warn", func(t *testing.T) {
		p := newProj(t, tasksOf(task("t", script))+hooksOf(hook("h", "event: [updated]", "run: t")))
		p.allow()
		if !p.d.Fire(m) {
			t.Fatal("Fire reported no run")
		}
		if got, want := p.warn.String(), "[h] h after updated a b\n"; got != want {
			t.Errorf("warn = %q, want %q", got, want)
		}
	})

	t.Run("gate output is the block output", func(t *testing.T) {
		p := newProj(t, tasksOf(task("t", script+"; exit 1"))+hooksOf(hook("h", "stage: before", "event: [updated]", "run: t")))
		p.allow()
		_, err := p.d.Gate(m)
		var blocked *BlockedError
		if !errors.As(err, &blocked) {
			t.Fatalf("Gate error = %v, want *BlockedError", err)
		}
		if want := "h before updated a b"; blocked.Output != want {
			t.Errorf("Output = %q, want %q", blocked.Output, want)
		}
	})
}

func TestD05_ArgsAreNotInterpretedByTheShell(t *testing.T) {
	p := newProj(t, tasksOf(task("t", pick(`printf '%s' "$1"`, `[Console]::Out.Write($args[0])`)))+
		hooksOf(hook("h", "event: [updated]", "run: t", "args: [title]")))
	p.allow()
	next := it("todo")
	next.Title = "$(echo pwned)"

	if !p.d.Fire(upd(it("todo"), next, "tags")) {
		t.Fatal("Fire reported no run")
	}
	if got, want := p.warn.String(), "[h] $(echo pwned)\n"; got != want {
		t.Errorf("task output = %q, want %q", got, want)
	}
}

func TestD06_GateSeesTheOldFileAndTheNewStatus(t *testing.T) {
	p := newProj(t, tasksOf(task("t", pick("grep status: \"$LIF_ITEM_PATH\"\necho \"$LIF_STATUS\"\nexit 1",
		"Get-Content -LiteralPath $env:LIF_ITEM_PATH | Select-String 'status:' | ForEach-Object { $_.Line }\necho \"$env:LIF_STATUS\"\nexit 1")))+
		hooksOf(hook("g", "stage: before", "event: [updated]", "run: t")))
	p.allow()
	writeFile(t, filepath.Join(p.store, "sub", "beans-x1--t.md"), "---\ntitle: T\nstatus: todo\n---\n")
	prev, next := it("todo"), it("completed")
	prev.Path, next.Path = "sub/beans-x1--t.md", "sub/beans-x1--t.md"

	_, err := p.d.Gate(upd(prev, next, "status"))
	var blocked *BlockedError
	if !errors.As(err, &blocked) {
		t.Fatalf("Gate error = %v, want *BlockedError", err)
	}
	for _, want := range []string{"todo", "completed"} {
		if !strings.Contains(blocked.Output, want) {
			t.Errorf("Output = %q, want it to contain %q", blocked.Output, want)
		}
	}
	if strings.Contains(blocked.Output, "status: completed") {
		t.Errorf("Output = %q: the file already holds the new status", blocked.Output)
	}
}

func TestD07_StdinIsEmpty(t *testing.T) {
	p := newProj(t, tasksOf(task("t", pick("if read l; then echo line; else echo EOF; fi",
		"if ($null -ne [Console]::In.ReadLine()) { echo line } else { echo EOF }")))+
		hooksOf(hook("h", "event: [updated]", "run: t")))
	p.allow()
	// Input waits on the process's own stdin; the task must not see it.
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := w.WriteString("typed ahead\n"); err != nil {
		t.Fatal(err)
	}
	w.Close()
	oldStdin := os.Stdin
	os.Stdin = r
	t.Cleanup(func() { os.Stdin = oldStdin; r.Close() })

	if !p.d.Fire(toProgress()) {
		t.Fatal("Fire reported no run")
	}
	if got, want := p.warn.String(), "[h] EOF\n"; got != want {
		t.Errorf("task output = %q, want %q", got, want)
	}
}

func TestD08_TwoKeysOfOneEnvNameFirstInSortedOrderWins(t *testing.T) {
	p := newProj(t, tasksOf(task("t", pick(`printf '[%s]' "$LIF_FIELD_MY_KEY"`, `[Console]::Out.Write("[$env:LIF_FIELD_MY_KEY]")`)))+
		hooksOf(hook("h", "event: [updated]", "run: t")))
	p.allow()
	next := it("todo")
	next.Extra = map[string]any{"my-key": "a", "my_key": "b"}

	if !p.d.Fire(upd(it("todo"), next, "my-key", "my_key")) {
		t.Fatal("Fire reported no run")
	}
	out := p.warn.String()
	if !strings.Contains(out, "[a]") {
		t.Errorf("warn = %q, want the task to print [a]", out)
	}
	if want := `warning: hook "h": extra key "my_key" maps to LIF_FIELD_MY_KEY, taken by "my-key"; ignored (args use the real key and have no such clash)` + "\n"; !strings.Contains(out, want) {
		t.Errorf("warn = %q, want it to contain %q", out, want)
	}

	// The clash is reported once per process, not again for the next event.
	p.warn.Reset()
	if !p.d.Fire(upd(it("todo"), next, "my-key", "my_key")) {
		t.Fatal("second Fire reported no run")
	}
	if out := p.warn.String(); strings.Contains(out, "warning:") {
		t.Errorf("second Fire warned again: %q", out)
	}
}

func TestD09_BuiltInNameWinsOverAnExtraKey(t *testing.T) {
	p := newProj(t, tasksOf(task("t", pick(`printf '%s' "$1"`, `[Console]::Out.Write($args[0])`)))+
		hooksOf(hook("h", "event: [updated]", "run: t", "args: [id]")))
	p.allow()
	next := it("todo")
	next.Extra = map[string]any{"id": "x"}

	if !p.d.Fire(upd(it("todo"), next, "id")) {
		t.Fatal("Fire reported no run")
	}
	if got, want := p.warn.String(), "[h] beans-x1\n"; got != want {
		t.Errorf("task output = %q, want %q", got, want)
	}
}

// TestEnvListsEveryVariable pins the whole environment contract of a hook
// task: D01-D09 each look at some of these variables.
func TestEnvListsEveryVariable(t *testing.T) {
	p := newProj(t, tasksOf(task("t", pick(
		`printf '%s\n' "NO_HOOKS=$LIF_NO_HOOKS" "HOOK=$LIF_HOOK" "STAGE=$LIF_STAGE" "EVENT=$LIF_EVENT" "CHANGED=$LIF_CHANGED" `+
			`"ID=$LIF_ITEM_ID" "PATH=$LIF_ITEM_PATH" "STATUS=$LIF_STATUS" "TYPE=$LIF_TYPE" "PARENT=$LIF_PARENT" "TAGS=$LIF_TAGS" `+
			`"PREV_STATUS=$LIF_PREV_STATUS" "PREV_TYPE=$LIF_PREV_TYPE" "PREV_PARENT=$LIF_PREV_PARENT" "PREV_TAGS=$LIF_PREV_TAGS" `+
			`"FIELD_K=$LIF_FIELD_K" "PREV_FIELD_K=$LIF_PREV_FIELD_K"`,
		`Write-Output "NO_HOOKS=$env:LIF_NO_HOOKS","HOOK=$env:LIF_HOOK","STAGE=$env:LIF_STAGE","EVENT=$env:LIF_EVENT","CHANGED=$env:LIF_CHANGED",`+
			`"ID=$env:LIF_ITEM_ID","PATH=$env:LIF_ITEM_PATH","STATUS=$env:LIF_STATUS","TYPE=$env:LIF_TYPE","PARENT=$env:LIF_PARENT","TAGS=$env:LIF_TAGS",`+
			`"PREV_STATUS=$env:LIF_PREV_STATUS","PREV_TYPE=$env:LIF_PREV_TYPE","PREV_PARENT=$env:LIF_PREV_PARENT","PREV_TAGS=$env:LIF_PREV_TAGS",`+
			`"FIELD_K=$env:LIF_FIELD_K","PREV_FIELD_K=$env:LIF_PREV_FIELD_K"`)))+
		hooksOf(hook("h", "event: [updated]", "run: t")))
	p.allow()
	prev := &item.Item{ID: "beans-x1", Path: "p/x.md", Status: "todo", Type: "task", Parent: "m1", Tags: []string{"a"},
		Extra: map[string]any{"k": "w"}}
	next := &item.Item{ID: "beans-x1", Path: "p/x.md", Status: "in-progress", Type: "feature", Parent: "m2", Tags: []string{"a", "b"},
		Extra: map[string]any{"k": "v"}}

	if !p.d.Fire(upd(prev, next, "status", "type", "parent", "tags", "k")) {
		t.Fatal("Fire reported no run")
	}
	want := strings.Join([]string{
		"NO_HOOKS=1", "HOOK=h", "STAGE=after", "EVENT=updated", "CHANGED=status type parent tags k",
		"ID=beans-x1", "PATH=" + filepath.Join(p.store, "p", "x.md"), "STATUS=in-progress", "TYPE=feature", "PARENT=m2", "TAGS=a b",
		"PREV_STATUS=todo", "PREV_TYPE=task", "PREV_PARENT=m1", "PREV_TAGS=a",
		"FIELD_K=v", "PREV_FIELD_K=w",
	}, "\n") + "\n"
	got := strings.ReplaceAll(p.warn.String(), "[h] ", "")
	if got != want {
		t.Errorf("task environment:\n%s\nwant:\n%s", got, want)
	}
}
