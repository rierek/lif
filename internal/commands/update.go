package commands

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/rierek/lif/internal/hooks"
	"github.com/rierek/lif/internal/output"
	"github.com/rierek/lif/internal/ui"
	"github.com/rierek/lif/pkg/candidates"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/spf13/cobra"
)

var (
	updateStatus          string
	updateType            string
	updatePriority        string
	updateTitle           string
	updateBody            string
	updateBodyFile        string
	updateBodyReplaceOld  string
	updateBodyReplaceNew  string
	updateBodyAppend      string
	updateParent          string
	updateRemoveParent    bool
	updateBlocking        []string
	updateRemoveBlocking  []string
	updateBlockedBy       []string
	updateRemoveBlockedBy []string
	updateTag             []string
	updateRemoveTag       []string
	updateSet             []string
	updateUnset           []string
	updateIfMatch         string
	updateJSON            bool
)

var updateCmd = &cobra.Command{
	Use:     "update <id> [id...]",
	Aliases: []string{"u"},
	Short:   "Update the properties of one or more items",
	Long: `Updates one or more properties of one or more existing items.

Every flag applies to every item named in the call. Every ID is resolved, and
--status's required fields, --parent's type and cycle rules, and the
--blocking/--blocked-by rules (no link to the item itself or to an unknown
item, no cycle) are checked for every item, before the first item is written.
--if-match carries one item's etag, so it accepts exactly one ID.`,
	Args: cobra.MinimumNArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		ctx := context.Background()
		resolver := newResolver()

		if err := validateExtraKeys(updateSet, updateUnset); err != nil {
			return cmdError(updateJSON, output.ErrValidation, "%s", err)
		}
		normalizedSet, err := normalizeCommitSets(updateSet)
		if err != nil {
			return cmdError(updateJSON, output.ErrValidation, "%s", err)
		}
		updateSet = normalizedSet

		if updateIfMatch != "" && len(args) > 1 {
			return cmdError(updateJSON, output.ErrValidation, "--if-match takes one item's etag, got %d ids", len(args))
		}

		targets, code, err := resolveBatchTargets(ctx, resolver, args)
		if err != nil {
			return cmdError(updateJSON, code, "%s", err)
		}

		input, changes, err := buildUpdateInput(cmd)
		if err != nil {
			return cmdError(updateJSON, output.ErrValidation, "%s", err)
		}

		// Extra front matter keys aren't part of buildUpdateInput's generated
		// UpdateBeanInput, but they still count as a change.
		if len(updateSet) > 0 || len(updateUnset) > 0 {
			changes = append(changes, "extra")
		}
		if len(changes) == 0 {
			return cmdError(updateJSON, output.ErrValidation,
				"no changes specified (use --status, --type, --priority, --title, --body, --parent, --blocking, --blocked-by, --tag, or their --remove-* variants)")
		}
		if updateIfMatch != "" {
			input.IfMatch = &updateIfMatch
		}

		setMap, err := extraSetMap(updateSet)
		if err != nil {
			return cmdError(updateJSON, output.ErrValidation, "%s", err)
		}

		// One core call judges the whole change before the first write: the
		// status policy, parent, type and link rules, and every etag. A gate
		// (hooks) answers per write: it can stop the loop inside the core at
		// any target, and the targets before it stay written. Each item lands
		// in a single UpdateItem -- field updates, body modifications,
		// relationship changes, and extra front matter keys all under one
		// etag, so a status change and the extra fields a status policy
		// demands (e.g. commit) can't be split across writes.
		batch := make([]itemgraph.ItemChange, len(targets))
		for i, target := range targets {
			batch[i] = itemgraph.ItemChange{ID: target.ID, Input: input}
		}
		done, err := resolver.UpdateItems(ctx, batch, itemcore.WithExtraOps(setMap, updateUnset))
		if err != nil {
			return updateFailure(updateJSON, len(targets) > 1, err)
		}

		// --json returns the resulting item directly (same schema as
		// `lif show --json`), not a {success,item,message} envelope
		// (beans-13ae); several IDs give an array.
		return emitBatchSuccess(updateJSON, done, output.SuccessSingle, func(b *item.Item) string {
			return ui.Success.Render("Updated ") + ui.ID.Render(b.ID) + " " + ui.Muted.Render(b.Path)
		})
	},
}

// buildUpdateInput constructs the GraphQL input from flags and returns which fields changed.
func buildUpdateInput(cmd *cobra.Command) (model.UpdateItemInput, []string, error) {
	var input model.UpdateItemInput
	var changes []string

	if cmd.Flags().Changed("status") {
		if !cfg.IsValidStatus(updateStatus) {
			return input, nil, fmt.Errorf("invalid status: %s (must be %s)", updateStatus, strings.Join(cfg.StatusNames(), ", "))
		}
		input.Status = &updateStatus
		changes = append(changes, "status")
	}

	if cmd.Flags().Changed("type") {
		if !cfg.IsValidType(updateType) {
			return input, nil, fmt.Errorf("invalid type: %s (must be %s)", updateType, strings.Join(cfg.TypeNames(), ", "))
		}
		input.Type = &updateType
		changes = append(changes, "type")
	}

	if cmd.Flags().Changed("priority") {
		if !cfg.IsValidPriority(updatePriority) {
			return input, nil, fmt.Errorf("invalid priority: %s (must be %s)", updatePriority, strings.Join(cfg.PriorityNames(), ", "))
		}
		input.Priority = &updatePriority
		changes = append(changes, "priority")
	}

	if cmd.Flags().Changed("title") {
		input.Title = &updateTitle
		changes = append(changes, "title")
	}

	// Handle body modifications
	if cmd.Flags().Changed("body") || cmd.Flags().Changed("body-file") {
		// Full body replacement
		body, err := resolveContent(updateBody, updateBodyFile)
		if err != nil {
			return input, nil, err
		}
		input.Body = &body
		changes = append(changes, "body")
	} else if cmd.Flags().Changed("body-replace-old") || cmd.Flags().Changed("body-append") {
		// Body modifications via bodyMod
		bodyMod := &model.BodyModification{}

		if cmd.Flags().Changed("body-replace-old") {
			// --body-replace-old requires --body-replace-new (enforced by MarkFlagsRequiredTogether)
			bodyMod.Replace = []*model.ReplaceOperation{
				{
					Old: item.UnescapeBody(updateBodyReplaceOld),
					New: item.UnescapeBody(updateBodyReplaceNew),
				},
			}
		}

		if cmd.Flags().Changed("body-append") {
			appendText, err := resolveAppendContent(updateBodyAppend)
			if err != nil {
				return input, nil, err
			}
			bodyMod.Append = &appendText
		}

		input.BodyMod = bodyMod
		changes = append(changes, "body")
	}

	// Handle tags using granular add/remove (consistent with relationships)
	if len(updateTag) > 0 {
		input.AddTags = updateTag
		changes = append(changes, "tags")
	}
	if len(updateRemoveTag) > 0 {
		input.RemoveTags = updateRemoveTag
		changes = append(changes, "tags")
	}

	// Handle parent relationship
	if cmd.Flags().Changed("parent") {
		input.Parent = &updateParent
		changes = append(changes, "parent")
	} else if updateRemoveParent {
		emptyParent := ""
		input.Parent = &emptyParent
		changes = append(changes, "parent")
	}

	// Handle blocking relationships
	if len(updateBlocking) > 0 {
		input.AddBlocking = updateBlocking
		changes = append(changes, "blocking")
	}
	if len(updateRemoveBlocking) > 0 {
		input.RemoveBlocking = updateRemoveBlocking
		changes = append(changes, "blocking")
	}

	// Handle blocked-by relationships
	if len(updateBlockedBy) > 0 {
		input.AddBlockedBy = updateBlockedBy
		changes = append(changes, "blocked-by")
	}
	if len(updateRemoveBlockedBy) > 0 {
		input.RemoveBlockedBy = updateRemoveBlockedBy
		changes = append(changes, "blocked-by")
	}

	return input, changes, nil
}

// isConflictError returns true if the error is an ETag-related conflict error.
func isConflictError(err error) bool {
	var mismatchErr *itemcore.ETagMismatchError
	var requiredErr *itemcore.ETagRequiredError
	return errors.As(err, &mismatchErr) || errors.As(err, &requiredErr) || errors.Is(err, itemcore.ErrRestoreConflict)
}

// mutationErrorCode maps a write-path error to the output error code that
// describes it. Split out of mutationError so that the batch verbs, which
// have to report a failure alongside the items already written, classify it
// exactly the same way. A gate that blocked the change is a policy violation,
// like a status policy that the item does not meet.
func mutationErrorCode(err error) string {
	// First: the cause can be a conflict, and a client must not retry this one.
	var partial *itemgraph.PartialWriteError
	if errors.As(err, &partial) {
		return output.ErrPartialWrite
	}
	if isConflictError(err) {
		return output.ErrConflict
	}
	var policyErr *itemcore.PolicyViolationError
	var blocked *hooks.BlockedError
	if errors.As(err, &policyErr) || errors.As(err, &blocked) {
		return output.ErrPolicy
	}
	var invalid *itemcore.ValidationError
	if errors.As(err, &invalid) {
		return output.ErrValidation
	}
	return output.ErrFileError
}

// mutationError returns a cmdError with the appropriate error code based on the error type.
func mutationError(jsonOutput bool, err error) error {
	return cmdError(jsonOutput, mutationErrorCode(err), "%s", err)
}

// refreshUpdateVocabularyHelp renders the status, type and priority flag texts
// from c; a nil c yields the built-in names.
func refreshUpdateVocabularyHelp(c *config.Config) {
	f := updateCmd.Flags()
	f.Lookup("status").Usage = "New status (" + strings.Join(c.StatusNames(), ", ") + ")"
	f.Lookup("type").Usage = "New type (" + strings.Join(c.TypeNames(), ", ") + ")"
	f.Lookup("priority").Usage = "New priority (" + strings.Join(c.PriorityNames(), ", ") + ", or empty to clear)"
}

func RegisterUpdateCmd(root *cobra.Command) {
	// Help text sources its allowed values from cfg's canonical accessors
	// (pkg/config/config.go StatusNames/TypeNames/PriorityNames), the same
	// read path the completion funcs below use -- no local copy of the name
	// lists (beans-pkq3 AC-02/AC-08, SC-01). cfg is nil here (Register* runs
	// before PersistentPreRunE loads it); StatusList/TypeList/PriorityList
	// are nil-receiver safe and fall back to DefaultStatuses/Types/Priorities.
	updateCmd.Flags().StringVarP(&updateStatus, "status", "s", "", "")
	updateCmd.Flags().StringVarP(&updateType, "type", "t", "", "")
	updateCmd.Flags().StringVarP(&updatePriority, "priority", "p", "", "")
	refreshUpdateVocabularyHelp(cfg)
	withConfiguredVocabulary(updateCmd, refreshUpdateVocabularyHelp)
	updateCmd.Flags().StringVar(&updateTitle, "title", "", "New title")
	updateCmd.Flags().StringVarP(&updateBody, "body", "d", "", "New body (use '-' to read from stdin)")
	updateCmd.Flags().StringVar(&updateBodyFile, "body-file", "", "Read body from file")
	updateCmd.Flags().StringVar(&updateBodyReplaceOld, "body-replace-old", "", "Text to find and replace (requires --body-replace-new)")
	updateCmd.Flags().StringVar(&updateBodyReplaceNew, "body-replace-new", "", "Replacement text (requires --body-replace-old)")
	updateCmd.Flags().StringVar(&updateBodyAppend, "body-append", "", "Text to append to body (use '-' for stdin)")
	updateCmd.Flags().StringVar(&updateParent, "parent", "", "Set parent item ID")
	updateCmd.Flags().BoolVar(&updateRemoveParent, "remove-parent", false, "Remove parent")
	updateCmd.Flags().StringArrayVar(&updateBlocking, "blocking", nil, "ID of item this blocks (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateRemoveBlocking, "remove-blocking", nil, "ID of item to unblock (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateBlockedBy, "blocked-by", nil, "ID of item that blocks this one (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateRemoveBlockedBy, "remove-blocked-by", nil, "ID of blocker item to remove (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateTag, "tag", nil, "Add tag (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateRemoveTag, "remove-tag", nil, "Remove tag (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateSet, "set", nil, "Set an extra front matter key as key=value (can be repeated)")
	updateCmd.Flags().StringArrayVar(&updateUnset, "unset", nil, "Remove an extra front matter key (can be repeated)")
	updateCmd.Flags().StringVar(&updateIfMatch, "if-match", "", "Only update if etag matches (optimistic locking); the item file is locked from the check to the write, so of two simultaneous updates with the same etag only one succeeds")
	updateCmd.MarkFlagsMutuallyExclusive("parent", "remove-parent")
	updateCmd.Flags().BoolVar(&updateJSON, "json", false, "Output as JSON")
	// body and body-file are mutually exclusive with body modifications
	updateCmd.MarkFlagsMutuallyExclusive("body", "body-file", "body-replace-old")
	updateCmd.MarkFlagsMutuallyExclusive("body", "body-file", "body-append")
	// body-replace-old and body-append can now be used together!
	updateCmd.MarkFlagsRequiredTogether("body-replace-old", "body-replace-new")
	updateCmd.ValidArgsFunction = completionUnbounded
	_ = updateCmd.RegisterFlagCompletionFunc("status", statusFlagCompletion)
	_ = updateCmd.RegisterFlagCompletionFunc("type", typeFlagCompletion)
	_ = updateCmd.RegisterFlagCompletionFunc("priority", priorityFlagCompletion)
	_ = updateCmd.RegisterFlagCompletionFunc("tag", tagFlagCompletion)
	_ = updateCmd.RegisterFlagCompletionFunc("parent", updateParentFlagCompletion)
	_ = updateCmd.RegisterFlagCompletionFunc("blocked-by", blockedByFlagCompletion)
	_ = updateCmd.RegisterFlagCompletionFunc("blocking", blockingFlagCompletion)
	root.AddCommand(updateCmd)
}

// statusFlagCompletion offers --status candidates for create/update/list:
// the merged status names from *config.Config's canonical accessor, never
// a second, independently maintained list (beans-pkq3 AC-02, SC-01).
func statusFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	return cfg.StatusNames(), completionDirective
}

// typeFlagCompletion is statusFlagCompletion's --type counterpart.
func typeFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	return cfg.TypeNames(), completionDirective
}

// priorityFlagCompletion is statusFlagCompletion's --priority counterpart.
func priorityFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	return cfg.PriorityNames(), completionDirective
}

// tagFlagCompletion offers every tag already in use across the store,
// annotated with its usage count, sourced from pkg/candidates.TagCandidates
// (beans-v725) -- beans-pkq3 AC-03. Shared by create/update/list/tag's
// --tag.
func tagFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	resolver := newResolver()
	tags, err := candidates.TagCandidates(context.Background(), resolver)
	if err != nil {
		return nil, completionDirective
	}
	out := make([]string, 0, len(tags))
	for _, t := range tags {
		out = append(out, fmt.Sprintf("%s\t%d item(s)", t.Tag, t.Count))
	}
	return out, completionDirective
}

// itemFlagCandidates formats an already-filtered item list as
// shell-completion candidates ("id\ttype title"), mirroring completion.go's
// itemIDCandidates shape for a caller that holds its own pkg/candidates
// result rather than every item in the store.
func itemFlagCandidates(items []*item.Item) []string {
	out := make([]string, 0, len(items))
	for _, b := range items {
		out = append(out, b.ID+"\t"+b.Type+" "+b.Title)
	}
	return out
}

// updateParentFlagCompletion offers update --parent candidates: items whose
// type is a valid parent for every item update's positional arguments name,
// excluding them and their descendants (candidates.ParentCandidates,
// beans-v725) -- beans-pkq3 AC-04.
func updateParentFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	if len(args) == 0 || core == nil {
		return nil, completionDirective
	}
	ids := make([]string, 0, len(args))
	types := make([]string, 0, len(args))
	for _, arg := range args {
		b, err := core.Get(arg)
		if err != nil {
			return nil, completionDirective
		}
		ids = append(ids, b.ID)
		types = append(types, b.Type)
	}
	resolver := newResolver()
	eligible, err := candidates.ParentCandidates(context.Background(), resolver, cfg, ids, types)
	if err != nil {
		return nil, completionDirective
	}
	return itemFlagCandidates(eligible), completionDirective
}

// blockedByFlagCompletion and blockingFlagCompletion both offer the same
// items: every other item in the store except the ones in the edited item's
// own subtree and on its parent chain (candidates.BlockingCandidates,
// beans-v725, beans-o8bs), because a link to those is refused.
func blockedByFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	return blockingLikeFlagCompletion(args)
}

func blockingFlagCompletion(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	return blockingLikeFlagCompletion(args)
}

// blockingLikeFlagCompletion is blockedByFlagCompletion's and
// blockingFlagCompletion's shared body: args[0], when present, is the item
// being updated, excluded from its own candidate list.
func blockingLikeFlagCompletion(args []string) ([]string, cobra.ShellCompDirective) {
	var itemID string
	if len(args) > 0 {
		itemID = args[0]
	}
	resolver := newResolver()
	eligible, err := candidates.BlockingCandidates(context.Background(), resolver, cfg, itemID)
	if err != nil {
		return nil, completionDirective
	}
	return itemFlagCandidates(eligible), completionDirective
}

// updateFailure reports the failure of UpdateItems. A refused check names the
// first failing item, and writes nothing. A failed write names the items
// already written, like every batch verb. The check's errors lead with the ID
// in a batch of several, unless the message names it already.
func updateFailure(jsonMode, several bool, err error) error {
	var batch *itemgraph.BatchError
	if !errors.As(err, &batch) {
		return mutationError(jsonMode, err)
	}
	first := batch.Failures[0]
	if !batch.Refused {
		return emitBatchFailure(jsonMode, batch.Written, first.Err)
	}
	if several && !namesID(first.Err.Error(), first.ID) {
		return cmdError(jsonMode, mutationErrorCode(first.Err), "%s: %s", first.ID, first.Err)
	}
	return mutationError(jsonMode, first.Err)
}

// namesID reports whether text names the item id as a whole word: beans-ab is
// not named by beans-abc.
func namesID(text, id string) bool {
	return regexp.MustCompile(`(^|[^\w-])` + regexp.QuoteMeta(id) + `($|[^\w-])`).MatchString(text)
}
