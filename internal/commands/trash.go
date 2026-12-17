package commands

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"text/tabwriter"
	"time"

	"github.com/rierek/lif/internal/output"
	"github.com/spf13/cobra"
)

var (
	trashListJSON      bool
	trashEmptyForce    bool
	trashEmptyOlderStr string
)

var trashCmd = &cobra.Command{
	Use:   "trash",
	Short: "List, restore and empty the trash of deleted items",
	Long: `Deleted items are moved to the trash, the folder .trash/ of the store, and not
removed. The trash keeps the item file, its attachments and the links that the
delete removed from other items, until 'lif trash empty' removes them for good.
The text of a deleted item stays on disk until then.

  lif trash list               what is in the trash
  lif trash restore <id>       bring an item back with its attachments and links
  lif trash empty              remove the trash for good`,
	Args: cobra.NoArgs,
	RunE: func(cmd *cobra.Command, args []string) error { return cmd.Help() },
}

var trashListCmd = &cobra.Command{
	Use:   "list",
	Short: "List the items in the trash, the most recently deleted first",
	Args:  cobra.NoArgs,
	RunE: func(cmd *cobra.Command, args []string) error {
		entries := core.TrashList()
		if trashListJSON {
			enc := json.NewEncoder(os.Stdout)
			enc.SetIndent("", "  ")
			return enc.Encode(entries)
		}
		if len(entries) == 0 {
			fmt.Println("The trash is empty.")
			return nil
		}
		w := tabwriter.NewWriter(os.Stdout, 0, 4, 2, ' ', 0)
		fmt.Fprintln(w, "ID\tDELETED\tTYPE\tTITLE")
		for _, e := range entries {
			fmt.Fprintf(w, "%s\t%s\t%s\t%s\n", e.ID, e.DeletedAt.Local().Format("2006-01-02 15:04"), e.Type, e.Title)
		}
		return w.Flush()
	},
}

var trashRestoreCmd = &cobra.Command{
	Use:   "restore <id>",
	Short: "Bring an item back from the trash",
	Long: `Moves the item file and its attachments back and re-adds the links that the
delete removed, as far as the linking item still exists. Links that cannot be
re-added are named. A restore fails and changes nothing when the item's old
path or ID is in use.`,
	Args: cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		b, notRestored, err := core.Restore(args[0])
		if err != nil {
			return cmdError(false, output.ErrFileError, "failed to restore %s: %v", args[0], err)
		}
		fmt.Printf("Restored %s (%s)\n", b.ID, b.Title)
		for _, l := range notRestored {
			fmt.Printf("Could not re-add the %s link of %s\n", l.Kind, l.From)
		}
		return nil
	},
}

var trashEmptyCmd = &cobra.Command{
	Use:   "empty",
	Short: "Remove the items in the trash for good",
	Long: `Removes the items in the trash for good, after confirmation (use -f to skip it).
--older-than limits it to the items deleted longer ago than the duration, for
example 720h or 30d.`,
	Args: cobra.NoArgs,
	RunE: func(cmd *cobra.Command, args []string) error {
		var before *time.Time
		if trashEmptyOlderStr != "" {
			d, err := parseAge(trashEmptyOlderStr)
			if err != nil {
				return err
			}
			t := time.Now().Add(-d)
			before = &t
		}

		n := 0
		for _, e := range core.TrashList() {
			if before == nil || e.DeletedAt.Before(*before) {
				n++
			}
		}
		if n == 0 {
			fmt.Println("Nothing to remove from the trash.")
			return nil
		}
		if !trashEmptyForce {
			fmt.Printf("Permanently remove %d item(s) from the trash? [y/N] ", n)
			answer, _ := bufio.NewReader(os.Stdin).ReadString('\n')
			if a := strings.TrimSpace(strings.ToLower(answer)); a != "y" && a != "yes" {
				fmt.Println("Cancelled")
				return nil
			}
		}
		removed, err := core.EmptyTrash(before)
		if err != nil {
			return cmdError(false, output.ErrFileError, "%v", err)
		}
		fmt.Printf("Removed %d item(s) from the trash\n", removed)
		return nil
	},
}

// parseAge reads a Go duration, or a whole number of days written "30d".
func parseAge(s string) (time.Duration, error) {
	if days, ok := strings.CutSuffix(s, "d"); ok {
		n, err := strconv.Atoi(days)
		if err != nil || n < 0 {
			return 0, fmt.Errorf("invalid --older-than %q: want a duration such as 720h or 30d", s)
		}
		return time.Duration(n) * 24 * time.Hour, nil
	}
	d, err := time.ParseDuration(s)
	if err != nil || d < 0 {
		return 0, fmt.Errorf("invalid --older-than %q: want a duration such as 720h or 30d", s)
	}
	return d, nil
}

func RegisterTrashCmd(root *cobra.Command) {
	trashListCmd.Flags().BoolVar(&trashListJSON, "json", false, "Output as JSON")
	trashEmptyCmd.Flags().BoolVarP(&trashEmptyForce, "force", "f", false, "Skip confirmation")
	trashEmptyCmd.Flags().StringVar(&trashEmptyOlderStr, "older-than", "", "Only items deleted longer ago than this duration (for example 720h or 30d)")
	trashRestoreCmd.ValidArgsFunction = trashIDCandidates
	trashCmd.AddCommand(trashListCmd, trashRestoreCmd, trashEmptyCmd)
	root.AddCommand(trashCmd)
}

// trashIDCandidates completes the first argument of restore with the IDs in the trash.
func trashIDCandidates(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	if len(args) > 0 || core == nil {
		return nil, completionDirective
	}
	var ids []string
	for _, e := range core.TrashList() {
		ids = append(ids, e.ID+"\t"+e.Title)
	}
	return ids, completionDirective
}
