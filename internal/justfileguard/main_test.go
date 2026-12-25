package justfileguard

import (
	"os"
	"testing"

	"github.com/rierek/lif/internal/gittest"
)

func TestMain(m *testing.M) {
	gittest.ClearEnv()
	os.Exit(m.Run())
}
