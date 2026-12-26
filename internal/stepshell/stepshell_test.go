package stepshell

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// pick returns the Unix or the Windows form of a script.
func pick(unix, windows string) string {
	if runtime.GOOS == "windows" {
		return windows
	}
	return unix
}

func output(t *testing.T, script string, args []string, errexit bool) (string, error) {
	t.Helper()
	out, err := Command(context.Background(), script, "name", args, errexit).Output()
	return strings.ReplaceAll(string(out), "\r\n", "\n"), err
}

func TestArgsArriveUnchanged(t *testing.T) {
	args := []string{"$(echo pwned)", "it's", `"d"`, `C:\dir\`, "‘q’", "héllo ✓", "", "a b"}
	script := pick(`printf '%s\n' "$#"; for a in "$@"; do printf '[%s]\n' "$a"; done`,
		`Write-Output $args.Count; foreach ($a in $args) { Write-Output "[$a]" }`)
	out, err := output(t, script, args, true)
	if err != nil {
		t.Fatal(err)
	}
	want := "8\n"
	for _, a := range args {
		want += "[" + a + "]\n"
	}
	if out != want {
		t.Fatalf("out = %q, want %q", out, want)
	}
}

func TestNoArgs(t *testing.T) {
	out, err := output(t, pick(`echo "$#"`, `Write-Output $args.Count`), nil, true)
	if err != nil || out != "0\n" {
		t.Fatalf("out = %q, err = %v; want 0", out, err)
	}
}

func TestExitCode(t *testing.T) {
	_, err := output(t, "exit 3", nil, true)
	var ee *exec.ExitError
	if !errors.As(err, &ee) || ee.ExitCode() != 3 {
		t.Fatalf("err = %v, want exit code 3", err)
	}
}

func TestErrexitStopsAtAFailingCommand(t *testing.T) {
	script := pick("false\necho after", "Get-Item -LiteralPath 'no such file'\nWrite-Output after")
	out, err := output(t, script, nil, true)
	if err == nil || strings.Contains(out, "after") {
		t.Fatalf("errexit: out = %q, err = %v; want a failure before after", out, err)
	}
	out, err = output(t, script, nil, false)
	if err != nil || out != "after\n" {
		t.Fatalf("no errexit: out = %q, err = %v; want after", out, err)
	}
}

func TestMultiLineScriptIsOneScript(t *testing.T) {
	out, err := output(t, pick("v=1\necho \"$v\"", "$v = 1\nWrite-Output $v"), nil, true)
	if err != nil || out != "1\n" {
		t.Fatalf("out = %q, err = %v; want 1", out, err)
	}
}

// With an empty PATH and SystemRoot, PowerShell is still an absolute path to
// Windows PowerShell: os/exec would look a relative one up in the step's
// directory. PowerShell itself does not start without SystemRoot, so the test
// only checks the path.
func TestPowerShellWithoutPathOrSystemRoot(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("steps run in sh here")
	}
	t.Setenv("PATH", "")
	t.Setenv("SystemRoot", "")
	ps := PowerShell()
	if !filepath.IsAbs(ps) || !strings.EqualFold(filepath.Base(ps), "powershell.exe") {
		t.Fatalf("PowerShell() = %q, want an absolute path to powershell.exe", ps)
	}
	if _, err := os.Stat(ps); err != nil {
		t.Fatal(err)
	}
}
