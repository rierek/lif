package gitutil

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

// Command is git with args in the folder dir. Every git call of lif is made
// here, because the folder can hold pulled files.
func Command(dir string, args ...string) *exec.Cmd {
	return CommandContext(context.Background(), dir, args...)
}

// CommandContext is Command that ends with ctx.
func CommandContext(ctx context.Context, dir string, args ...string) *exec.Cmd {
	return InFolder(exec.CommandContext(ctx, "git", append([]string{"-c", "safe.bareRepository=explicit"}, args...)...), dir)
}

// InFolder makes cmd, which is git or a program that calls git, run in dir. It
// does not start where git would find a bare repository.
//
// Git takes a folder with HEAD, objects and refs for one and goes by its config,
// which can name commands to run. Such files can come with a pull into a folder
// below the top of a repository. Git from 2.38 on is told to use none of them
// (safe.bareRepository), but an older one ignores that setting.
func InFolder(cmd *exec.Cmd, dir string) *exec.Cmd {
	cmd.Dir = dir
	if at := bareLooking(dir); at != "" && cmd.Err == nil {
		cmd.Err = fmt.Errorf("the folder %q looks like a bare Git repository, and lif runs no git there", filepath.Base(at))
	}
	return cmd
}

// CheckFolder is the reason why lif runs no git in dir, or nil.
func CheckFolder(dir string) error { return InFolder(&exec.Cmd{}, dir).Err }

// bareLooking is the folder that git would try as a bare repository on its way
// up from dir, "" when it comes to a .git first. No pull brings a .git.
func bareLooking(dir string) string {
	if os.Getenv("GIT_DIR") != "" { // git does not look then
		return ""
	}
	at, err := filepath.Abs(dir)
	if err != nil {
		return ""
	}
	if real, err := filepath.EvalSymlinks(at); err == nil {
		at = real
	}
	for {
		has := func(name string) bool {
			info, err := os.Lstat(filepath.Join(at, name))
			// A folder "head" is no HEAD, also on a disk that ignores the case.
			return err == nil && !(name == "HEAD" && info.IsDir())
		}
		if has(".git") {
			return ""
		}
		// Without refs it is no repository, but git finds that out last. By then it
		// has followed objects, which can be a link to another computer.
		if has("HEAD") && (has("objects") || has("commondir")) {
			return at
		}
		above := filepath.Dir(at)
		if above == at {
			return ""
		}
		at = above
	}
}
