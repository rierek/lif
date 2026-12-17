package itemgraph

import (
	"errors"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/itemcore"
)

func TestCompleteInput(t *testing.T) {
	for _, blank := range []string{"", "   ", "\n \n"} {
		in := CompleteInput(blank)
		if in.Status == nil || *in.Status != "completed" || in.BodyMod != nil {
			t.Fatalf("CompleteInput(%q): want status only, got %+v", blank, in)
		}
	}
	in := CompleteInput("    code first\nthen text")
	if got := *in.BodyMod.Append; got != "## Summary of Changes\n\n    code first\nthen text" {
		t.Errorf("indented summary section = %q", got)
	}
	in = CompleteInput("Did it.")
	if got := *in.BodyMod.Append; got != "## Summary of Changes\n\nDid it." {
		t.Errorf("summary section = %q", got)
	}
}

func TestScrapInput(t *testing.T) {
	in, err := ScrapInput("Not needed.")
	if err != nil {
		t.Fatal(err)
	}
	if *in.Status != "scrapped" || *in.BodyMod.Append != "## Reason for Scrapping\n\nNot needed." {
		t.Errorf("unexpected input %+v", in)
	}
	for _, blank := range []string{"", "  \n"} {
		_, err := ScrapInput(blank)
		var ve *itemcore.ValidationError
		if !errors.As(err, &ve) || !strings.Contains(err.Error(), "reason is required") {
			t.Errorf("ScrapInput(%q) = %v, want validation error 'reason is required'", blank, err)
		}
	}
}
