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
)

func TestRepoSwitchRemembersLastRepoOnlyInACmd(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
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
	m := fixtureModel(t, fixtureBeans())
	msg, ok := editInEditor("body", ".md")().(editorPreparedMsg)
	if !ok || msg.err != nil {
		t.Fatalf("editInEditor Cmd result = %+v", msg)
	}
	defer os.Remove(msg.path)
	if _, err := os.Stat(msg.path); err != nil {
		t.Fatalf("temp file missing after the Cmd ran: %v", err)
	}
	if _, cmd := m.Update(editorPreparedMsg{path: msg.path, initial: "body", cmd: exec.Command("true")}); cmd == nil {
		t.Fatal("a prepared editor must be handed to tea.ExecProcess")
	}
	_, cmd := m.Update(editorPreparedMsg{err: errors.New("no temp dir")})
	if cmd == nil {
		t.Fatal("a preparation error must come back as a Msg")
	}
	if fin, ok := cmd().(editorFinishedMsg); !ok || fin.err == nil {
		t.Fatalf("preparation error result = %+v, want editorFinishedMsg with err", fin)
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
