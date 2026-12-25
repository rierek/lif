package commands

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/rierek/lif/internal/output"
	"github.com/rierek/lif/internal/ui"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph"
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
that stand before the target get one too, so that they keep their place. Where
two neighbours share a key, the following siblings get new ones. The other items
written are named. Nothing is written for an item whose order already holds it
at the target. --before and --after take a sibling with the same parent and
status. Archived items are refused.`,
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
		placed, others, err := resolver.PlaceItem(ctx, b.ID, position, anchor, b.ETag())
		if err != nil {
			return orderFailure(err)
		}

		if orderJSON {
			if len(others) == 0 {
				return output.SuccessSingle(placed)
			}
			also := make([]output.OrderedItem, len(others))
			for i, o := range others {
				also[i] = output.OrderedItem{ID: o.ID, Title: o.Title}
			}
			return output.SuccessOrdered(placed, also)
		}
		fmt.Println(ui.Success.Render("Ordered ") + ui.ID.Render(placed.ID) + " " + ui.Muted.Render(placed.Path))
		if len(others) > 0 {
			names := make([]string, len(others))
			for i, o := range others {
				names[i] = ui.ID.Render(o.ID) + " " + o.Title
			}
			fmt.Println("Also gave an order to: " + strings.Join(names, ", "))
		}
		return nil
	},
}

// orderFailure reports a failed placement as update reports a failed batch; a
// write that stopped half way also names what it left unwritten.
func orderFailure(err error) error {
	var batch *itemgraph.BatchError
	if errors.As(err, &batch) && !batch.Refused {
		first := batch.Failures[0]
		left := strings.Join(append([]string{first.ID}, batch.Skipped...), ", ")
		return emitBatchFailure(orderJSON, batch.Written, fmt.Errorf("%w (not written: %s)", first.Err, left))
	}
	return updateFailure(orderJSON, true, err)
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
