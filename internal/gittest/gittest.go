// Package gittest keeps tests that run git away from the caller's repository.
package gittest

import (
	"os"
	"strings"
)

// ClearEnv unsets every GIT_* variable of this process, for TestMain: git sets
// GIT_DIR in a pre-push hook of a linked worktree, and a git run that inherits
// it writes into that repository instead of the test's own.
func ClearEnv() {
	for _, v := range os.Environ() {
		if name, _, _ := strings.Cut(v, "="); strings.HasPrefix(name, "GIT_") {
			os.Unsetenv(name)
		}
	}
}
