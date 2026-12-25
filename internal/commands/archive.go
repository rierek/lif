package commands

import (
	"errors"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/rierek/lif/internal/output"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/spf13/cobra"
)

var archiveJSON bool

var archiveCmd = &cobra.Command{
	Use:   "archive",
	Args:  cobra.NoArgs,
	Short: "Move completed/scrapped items to the archive",
	Long: `Moves all items with status "completed" or "scrapped" to the archive directory (.lif/archive/).
Archived items are preserved for project memory and remain visible in all queries.
The archive keeps the main .lif directory tidy while preserving project history.
A project that still uses the legacy name .beans has its archive in .beans/archive/.

Relationships (parent, blocking) are preserved in archived items.

An item that cannot move (a file of its name is in the archive already, a
worktree holds a version of it, it cannot be read) stays where it is: the
others are archived, each refused one is named with the reason, and the command
exits with an error.`,
	RunE: func(cmd *cobra.Command, args []string) error {
		allItems := core.All()

		// Find items with any archive status
		var archiveItems []*item.Item
		archiveSet := make(map[string]bool)
		for _, b := range allItems {
			if cfg.IsArchiveStatus(b.Status) && !itemcore.IsArchivedPath(b.Path) {
				archiveItems = append(archiveItems, b)
				archiveSet[b.ID] = true
			}
		}

		if len(archiveItems) == 0 {
			if archiveJSON {
				return output.SuccessMessage("No items to archive")
			}
			fmt.Println("No items with archive status to archive.")
			return nil
		}

		// Sort items for consistent display
		cfg.Sorter().Sort(archiveItems, item.SortDefault, false)

		// Archive all items with archive status, past those that are refused.
		var refused []output.Refusal
		code := output.ErrValidation
		for _, b := range archiveItems {
			if err := core.Archive(b.ID, nil); err != nil {
				var invalid *itemcore.ValidationError
				if !errors.As(err, &invalid) {
					code = output.ErrFileError
				}
				refused = append(refused, output.Refusal{ID: b.ID, Error: err.Error()})
			}
		}

		archived := len(archiveItems) - len(refused)
		done := fmt.Sprintf("Archived %d item(s) to %s", archived, filepath.Base(core.Root())+"/archive/")
		if len(refused) == 0 {
			if archiveJSON {
				return output.SuccessMessage(done)
			}
			fmt.Println(done)
			return nil
		}

		lines := make([]string, len(refused))
		for i, r := range refused {
			lines[i] = fmt.Sprintf("failed to archive item %s: %s", r.ID, r.Error)
		}
		failed := strings.Join(lines, "\n")
		if archiveJSON {
			return output.Refused(archived, done, failed, code, refused)
		}
		fmt.Println(done)
		return errors.New(failed)
	},
}

func RegisterArchiveCmd(root *cobra.Command) {
	archiveCmd.Flags().BoolVar(&archiveJSON, "json", false, "Output as JSON")
	root.AddCommand(archiveCmd)
}
