package commands

import (
	"context"
	"fmt"

	"github.com/rierek/lif/internal/output"
	"github.com/rierek/lif/internal/ui"
	"github.com/rierek/lif/pkg/item"
	"github.com/spf13/cobra"
)

var (
	orderAfter  string
	orderBefore string
	orderFirst  bool
	orderLast   bool
	orderJSON   bool
)

var orderCmd = &cobra.Command{
	Use:   "order <id>",
	Short: "Place an item relative to its siblings",
	Long: `Places an item among its siblings: the items with the same parent and the
same status, archived ones left out, in the order lif list shows them. The
position is a manual order key (field order, a fractional index).

A move usually writes only the item file being placed. Siblings without an order
that stand before the target get one too, so that they keep their place: each of
these files is written once. An item that already stands at the target is not
written. --before and --after take a sibling with the same parent and status.`,
	Args: cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		ctx := context.Background()
		resolver := newResolver()

		if !orderFirst && !orderLast && orderAfter == "" && orderBefore == "" {
			return cmdError(orderJSON, output.ErrValidation,
				"one of --after, --before, --first, or --last is required")
		}

		b, err := resolver.Item(ctx, args[0])
		if err != nil {
			return cmdError(orderJSON, output.ErrNotFound, "failed to find item: %v", err)
		}
		if b == nil {
			return cmdError(orderJSON, output.ErrNotFound, "item not found: %s", args[0])
		}

		position, anchor := item.PlaceFirst, (*string)(nil)
		switch {
		case orderLast:
			position = item.PlaceLast
		case orderAfter != "":
			position, anchor = item.PlaceAfter, &orderAfter
		case orderBefore != "":
			position, anchor = item.PlaceBefore, &orderBefore
		}
		// The etag of what was just read, never none: under require_if_match
		// the write would fail, and without it nothing would guard the item.
		b, err = resolver.PlaceItem(ctx, b.ID, position, anchor, b.ETag())
		if err != nil {
			return mutationError(orderJSON, err)
		}

		if orderJSON {
			return output.SuccessSingle(b)
		}
		fmt.Println(ui.Success.Render("Ordered ") + ui.ID.Render(b.ID) + " " + ui.Muted.Render(b.Path))
		return nil
	},
}

// RegisterOrderCmd adds the order command to root. Flag registration is
// idempotent (guarded by a Lookup check) because orderCmd is a package-level
// singleton and tests that want to exercise cobra's flag-group validation
// (MarkFlagsMutuallyExclusive fires during Execute(), not when calling RunE
// directly) need to register it into a throwaway root without panicking on
// a second flag definition.
func RegisterOrderCmd(root *cobra.Command) {
	if orderCmd.Flags().Lookup("after") == nil {
		orderCmd.Flags().StringVar(&orderAfter, "after", "", "Place after this sibling item")
		orderCmd.Flags().StringVar(&orderBefore, "before", "", "Place before this sibling item")
		orderCmd.Flags().BoolVar(&orderFirst, "first", false, "Place before all siblings")
		orderCmd.Flags().BoolVar(&orderLast, "last", false, "Place after all siblings")
		orderCmd.Flags().BoolVar(&orderJSON, "json", false, "Output as JSON")
		orderCmd.MarkFlagsMutuallyExclusive("after", "before", "first", "last")
	}
	orderCmd.ValidArgsFunction = completionUpTo(1)
	root.AddCommand(orderCmd)
}
