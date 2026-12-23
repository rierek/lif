// Package stepshell builds the command that runs a user-written script: a task
// or hook step, or the worktree setup command. Scripts run in sh on Unix and in
// PowerShell on Windows, which ships no sh.
package stepshell

import (
	"context"
	"encoding/base64"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"unicode/utf16"
)

// Command returns a command that runs script with args as its positional
// arguments. With errexit a failing command stops the script.
//
// On Unix that is sh -ec (or -c) with name as $0 and args as $1, $2, ...
//
// On Windows it is pwsh, else Windows PowerShell, with args in $args; name is
// not used. errexit sets $ErrorActionPreference to Stop and
// $PSNativeCommandUseErrorActionPreference, which PowerShell 7.4 and later
// honor, so there a failing native command stops the script too.
func Command(ctx context.Context, script, name string, args []string, errexit bool) *exec.Cmd {
	if runtime.GOOS == "windows" {
		return exec.CommandContext(ctx, PowerShell(), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", powershellScript(script, args, errexit))
	}
	flag := "-c"
	if errexit {
		flag = "-ec"
	}
	return exec.CommandContext(ctx, sh(), append([]string{flag, script, name}, args...)...)
}

// sh is sh from PATH, else /bin/sh: cron and launchd start with a bare PATH.
func sh() string {
	if p, err := exec.LookPath("sh"); err == nil {
		return p
	}
	return "/bin/sh"
}

// PowerShell is the absolute path of the PowerShell that runs steps on Windows:
// pwsh from PATH, else Windows PowerShell from PATH, else from its fixed place
// in the system directory.
func PowerShell() string {
	for _, name := range []string{"pwsh.exe", "powershell.exe"} {
		if p, err := exec.LookPath(name); err == nil {
			return p
		}
	}
	return filepath.Join(systemDir(), "WindowsPowerShell", "v1.0", "powershell.exe")
}

// powershellScript puts a one-line prelude before script. The prelude writes
// UTF-8 instead of the console code page, hides progress bars and sets $args.
// Each argument travels base64-encoded, so no quote or $ in it reaches the
// parser. One line keeps the line numbers in errors off by one only.
func powershellScript(script string, args []string, errexit bool) string {
	var b strings.Builder
	b.WriteString("try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}; ")
	b.WriteString("$OutputEncoding = [Console]::OutputEncoding; $ProgressPreference = 'SilentlyContinue'; ")
	if errexit {
		b.WriteString("$ErrorActionPreference = 'Stop'; $PSNativeCommandUseErrorActionPreference = $true; ")
	}
	b.WriteString("$args = @(@(")
	for i, a := range args {
		if i > 0 {
			b.WriteString(",")
		}
		b.WriteString("'" + utf16Base64(a) + "'")
	}
	b.WriteString(") | ForEach-Object { [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($_)) })\n")
	b.WriteString(script)
	return b.String()
}

// utf16Base64 is s as base64 of UTF-16LE, the form .NET's Encoding.Unicode reads.
func utf16Base64(s string) string {
	u := utf16.Encode([]rune(s))
	b := make([]byte, 0, 2*len(u))
	for _, c := range u {
		b = append(b, byte(c), byte(c>>8))
	}
	return base64.StdEncoding.EncodeToString(b)
}
