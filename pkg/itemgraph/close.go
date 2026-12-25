package itemgraph

import (
	"strings"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// Statuses written by complete and scrap. CLI, TUI and GraphQL share them with
// the section texts below, so no client holds a status name (D95).
const (
	StatusCompleted = "completed"
	StatusScrapped  = config.StatusScrapped
)

// CompleteInput is the update of `lif complete`: status completed, and the
// summary appended under "## Summary of Changes" unless it is blank.
func CompleteInput(summary string) model.UpdateItemInput {
	status := StatusCompleted
	input := model.UpdateItemInput{Status: &status}
	if strings.TrimSpace(summary) != "" {
		section := "## Summary of Changes\n\n" + summary
		input.BodyMod = &model.BodyModification{Append: &section}
	}
	return input
}

// ScrapInput is the update of `lif scrap`: status scrapped, and the reason
// appended under "## Reason for Scrapping". A blank reason is refused.
func ScrapInput(reason string) (model.UpdateItemInput, error) {
	if strings.TrimSpace(reason) == "" {
		return model.UpdateItemInput{}, itemcore.Invalid("reason is required")
	}
	status := StatusScrapped
	section := "## Reason for Scrapping\n\n" + reason
	return model.UpdateItemInput{
		Status:  &status,
		BodyMod: &model.BodyModification{Append: &section},
	}, nil
}
