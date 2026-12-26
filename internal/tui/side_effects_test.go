package tui

// side_effects_test.go — ARC-12: Update starts no process and writes no file;
// each effect runs in a Cmd and its outcome returns as a Msg.

import (
	"errors"
	"os"
	"os/exec"
	"strings"
	"testing"

	"github.com/rierek/lif/internal/tui/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/testhome"
)

func TestRepoSwitchRemembersLastRepoOnlyInACmd(t *testing.T) {
	testhome.Set(t, t.TempDir())
	m := fixtureModel(t, fixtureBeans())
	repo := t.TempDir()
	tm, cmd := m.applyRepoSwitched(repoSwitchedMsg{store: newTestStore(t), repoDir: repo, beans: []*item.Item{}})
	if cmd == nil {
		t.Fatal("applyRepoSwitched returned no Cmd")
	}
	if st, _ := config.Load(); st.LastRepo != "" {
		t.Fatalf("Update wrote last_repo %q synchronously", st.LastRepo)
	}
	if msg, ok := setLastRepoCmd(repo)().(lastRepoSavedMsg); !ok || msg.err != nil {
		t.Fatalf("setLastRepoCmd result = %+v", msg)
	}
	if st, _ := config.Load(); st.LastRepo != repo {
		t.Fatalf("last_repo = %q after the Cmd ran, want %q", st.LastRepo, repo)
	}
	mm := step(t, tm.(model), lastRepoSavedMsg{err: errors.New("disk full")})
	if mm.toast == nil || mm.toast.kind != toastError || !strings.Contains(mm.toast.title, "disk full") {
		t.Fatalf("a failed write must show an error toast, got %+v", mm.toast)
	}
}

func TestEditorTempFileIsWrittenInACmd(t *testing.T) {
	tmp := t.TempDir()
	t.Setenv("TMPDIR", tmp)
	t.Setenv("VISUAL", "")
	t.Setenv("EDITOR", "true")
	m := fixtureModel(t, fixtureBeans())
	m.editorTarget = "tk-1"

	// Update's own step (the raw item arrives) must not touch the temp dir.
	_, cmd := m.Update(beanRawLoadedMsg{id: "tk-1", raw: "body"})
	if cmd == nil {
		t.Fatal("no editor Cmd")
	}
	if entries, _ := os.ReadDir(tmp); len(entries) != 0 {
		t.Fatalf("Update wrote %d file(s) to the temp dir before the Cmd ran", len(entries))
	}
	msg, ok := cmd().(editorPreparedMsg)
	if !ok || msg.err != nil {
		t.Fatalf("editor Cmd result = %+v", msg)
	}
	if _, err := os.Stat(msg.path); err != nil {
		t.Fatalf("temp file missing after the Cmd ran: %v", err)
	}
	defer os.Remove(msg.path)

	if _, cmd := m.Update(editorPreparedMsg{path: msg.path, initial: "body", cmd: exec.Command("true")}); cmd == nil {
		t.Fatal("a prepared editor must be handed to tea.ExecProcess")
	}
	_, cmd = m.Update(editorPreparedMsg{err: errors.New("no temp dir")})
	if cmd == nil {
		t.Fatal("a preparation error must come back as a Msg")
	}
	if fin, ok := cmd().(editorFinishedMsg); !ok || fin.err == nil {
		t.Fatalf("preparation error result = %+v, want editorFinishedMsg with err", fin)
	}
}

// The editor binary is resolved when the Cmd is built (Update's goroutine),
// not when it runs: a settings save in between must not change or race it.
func TestEditorBinaryIsResolvedBeforeTheCmdRuns(t *testing.T) {
	resetConfiguredEditor(t)
	t.Setenv("TMPDIR", t.TempDir())
	configuredEditor = "first-editor"
	cmd := editInEditor("body", ".md")
	configuredEditor = "second-editor"
	msg := cmd().(editorPreparedMsg)
	defer os.Remove(msg.path)
	if msg.err != nil || len(msg.cmd.Args) == 0 || msg.cmd.Args[0] != "first-editor" {
		t.Fatalf("prepared command = %+v (err %v), want first-editor", msg.cmd, msg.err)
	}
}

func TestSavedSettingsRefreshTheLobbyRepoList(t *testing.T) {
	m := lobbyFixtureModelWithClient(t, nil)
	s := m.settings
	s.Repos = []string{"/tmp/repo-a", "/tmp/repo-b"}
	mm := step(t, m, settingsSavedMsg{settings: s})
	if mm.repoList.length != 2 {
		t.Fatalf("repo list length = %d after saving 2 repos, want 2", mm.repoList.length)
	}
}
