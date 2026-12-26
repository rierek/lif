package itemcore

import (
	"os"
	"testing"

	"github.com/rierek/lif/pkg/testhome"
)

func TestMain(m *testing.M) {
	os.Exit(testhome.Run(m))
}
