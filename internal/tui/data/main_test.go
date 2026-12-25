package data

import (
	"os"
	"testing"

	"github.com/rierek/lif/internal/gittest"
)

// TestMain keeps a developer's global hooks out of the tests; tests that
// exercise hooks reset LIF_NO_HOOKS themselves.
func TestMain(m *testing.M) {
	gittest.ClearEnv()
	os.Setenv("LIF_NO_HOOKS", "1")
	os.Exit(m.Run())
}
