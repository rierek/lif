package commands

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/rierek/lif/internal/storeroot"
	"github.com/rierek/lif/internal/ui"
	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/integrity"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/spf13/cobra"
)

var (
	checkJSON   bool
	checkFix    bool
	checkStrict bool
)

type checkResult struct {
	Success           bool                      `json:"success"`
	ConfigErrors      []string                  `json:"config_errors"`
	ItemIssues        *itemcore.LinkCheckResult `json:"item_issues,omitempty"`
	Fixed             int                       `json:"fixed,omitempty"`
	PolicyWarnings    []string                  `json:"policy_warnings,omitempty"`
	AttachmentOrphans []string                  `json:"attachment_orphans,omitempty"`
	LegacyNames       []string                  `json:"legacy_names,omitempty"`
}

// legacyNameWarnings returns one warning per legacy store name in use, each
// naming the legacy name, the new name and the step that ends it. It reads
// the outcome of the name levels from res and never from the environment.
func legacyNameWarnings(res storeroot.Resolution, c *config.Config, storeRoot string) []string {
	var out []string
	file := filepath.Base(c.ConfigFile())
	if res.LegacyConfigFile {
		out = append(out, fmt.Sprintf("config file %s is a legacy name: run `git mv %s %s` in %s",
			file, config.LegacyConfigFileName, config.ConfigFileName, c.ConfigDir()))
	}
	if res.LegacySectionKey {
		out = append(out, fmt.Sprintf("section key %s: in %s is a legacy name: rename the key to %s:",
			config.LegacySectionKey, file, config.SectionKey))
	}
	if res.LegacyStoreDir {
		move := fmt.Sprintf("run `git mv %s %s` in %s", config.LegacyDefaultStoreDir, config.DefaultStoreDir, filepath.Dir(storeRoot))
		msg := fmt.Sprintf("store directory %s is a legacy name: %s", config.LegacyDefaultStoreDir, move)
		switch res.StoreDirSource {
		case storeroot.SourceConfig:
			msg += fmt.Sprintf(", then change path: %s to path: %s in %s",
				c.Items.Path, filepath.Join(filepath.Dir(c.Items.Path), config.DefaultStoreDir), file)
			if res.LegacyConfigFile {
				msg += fmt.Sprintf(", and run `git mv %s %s`", config.LegacyConfigFileName, config.ConfigFileName)
			}
		case storeroot.SourceFlag:
			msg += fmt.Sprintf(", then pass the new directory to --%s", storePathFlag)
		case storeroot.SourceEnv:
			msg += fmt.Sprintf(", then point %s at the new directory", config.StoreEnvVar)
		}
		out = append(out, msg)
	}
	if res.LegacyEnv {
		out = append(out, fmt.Sprintf("environment variable %s is a legacy name: export %s instead",
			config.LegacyStoreEnvVar, config.StoreEnvVar))
	}
	return out
}

// legacyWorktreeWarnings returns the warnings for the legacy worktree root and
// for each worktree on a legacy branch of the repository at repoDir. It is
// read-only. Outside a git repository the branch scan finds nothing.
func legacyWorktreeWarnings(c *config.Config, repoDir string) []string {
	var out []string
	project := c.GetProjectName()
	if project == "" && c.ConfigDir() != "" {
		project = filepath.Base(c.ConfigDir())
	}
	if root, legacy, err := c.ResolveWorktreePath(project); err == nil && legacy {
		out = append(out, fmt.Sprintf("worktree root %s is a legacy name: remove the remaining worktrees, then delete %s; new worktrees go to ~/%s/worktrees/%s",
			root, root, config.HomeDir, filepath.Base(root)))
	}
	if wts, err := worktree.LegacyBranchWorktrees(repoDir); err == nil {
		for _, wt := range wts {
			id := strings.TrimPrefix(wt.Branch, config.LegacyWorktreeBranchPrefix)
			out = append(out, fmt.Sprintf("worktree %s is on legacy branch %s: finish or remove it, or run `git branch -m %s %s%s`",
				wt.Path, wt.Branch, wt.Branch, config.WorktreeBranchPrefix, id))
		}
	}
	return out
}

var checkCmd = &cobra.Command{
	Use:   "check",
	Args:  cobra.NoArgs,
	Short: "Validate configuration and item integrity",
	Long: `Checks configuration and item integrity, including:
- Configuration settings (colors, default type, priority and tags, ID prefix)
- Item types that the configuration still defines
- Item fields: unknown status or priority, invalid tags, parent of a type the configuration does not allow, parentless items of a type with a non-empty parents list (policy warning)
- Item file names: a file whose name gives another ID than the file records in its "# <id>" line (a file renamed by hand), with the links that now dangle
- Broken links (links to non-existent items)
- Self-references (items linking to themselves)
- Circular dependencies (cycles of blocking links, whichever field stores them, and of parent links; a blocker below or above the item it blocks)
- Redundant blocking edges (an edge A → B whose order already holds through other blocking links; a policy warning, exit 1 under --strict)

Use --fix to automatically remove broken links, self-references and redundant
blocking edges. A redundant edge is a blocked_by or blocking link that already
holds through other blocking links; --fix names the path through which each
removed edge still holds.

A link to the ID that a file renamed by hand still records is kept and reported
as kept: it works again when the file has its ID back
(lif rename <id> <recorded-id>).
Note: Cycles cannot be auto-fixed and require manual intervention.`,
	RunE: func(cmd *cobra.Command, args []string) error {
		var fixed int
		// Judged once, on the store as it is before --fix writes.
		repoDir, _ := os.Getwd()
		report := integrity.Check(core, cfg, repoDir)
		configErrors := report.Texts(integrity.ConfigRules...)

		// === Configuration checks ===
		if !checkJSON {
			fmt.Println(ui.Bold.Render("Configuration"))
			passed := func(format string, a ...any) {
				fmt.Printf("  %s %s\n", ui.Success.Render("✓"), fmt.Sprintf(format, a...))
			}
			holds := func(rules ...integrity.Rule) bool { return len(report.Texts(rules...)) == 0 }

			passed("Statuses defined (%d hardcoded)", len(config.DefaultStatuses))
			passed("Default status '%s' exists", cfg.GetDefaultStatus())
			if t := cfg.GetDefaultType(); t != "" && holds(integrity.DefaultType) {
				passed("Default type '%s' is valid", t)
			}
			if holds(integrity.UnknownType) {
				passed("Every item carries a known type")
			}
			if holds(integrity.UnknownStatus, integrity.UnknownPriority, integrity.InvalidTag, integrity.InvalidParent) {
				passed("Status, priority, tags and hierarchy are valid")
			}
			if holds(integrity.FileIDMismatch) {
				passed("File names give the IDs the files record")
			}
			if holds(integrity.DuplicateID) {
				passed("Every ID belongs to one file")
			}
			if effort := cfg.GetDefaultEffort(); effort != "" && holds(integrity.DefaultEffort) {
				passed("Default effort '%s' is valid", effort)
			}
			if holds(integrity.StatusColor) {
				passed("All status colors valid")
			}
			if holds(integrity.StatusColor, integrity.TypeColor) {
				passed("All type colors valid")
			}
			if holds(integrity.PrefixConsistency) {
				passed("Prefix consistency valid")
			}
			for _, e := range configErrors {
				fmt.Printf("  %s %s\n", ui.Danger.Render("✗"), e)
			}
		}

		// === Item link checks ===
		if !checkJSON {
			fmt.Println()
			fmt.Println(ui.Bold.Render("Item Links"))
		}

		linkResult := report.Links

		// Handle --fix mode
		if checkFix && (len(linkResult.BrokenLinks) > 0 || len(linkResult.SelfLinks) > 0) {
			away := itemcore.RenamedAwayIDs(core.All(), cfg.AllowedPrefixes())
			fixedCount, err := core.FixBrokenLinks()
			if err != nil {
				return fmt.Errorf("fixing broken links: %w", err)
			}
			fixed = fixedCount

			// A link to the ID that a renamed file still records is not fixed:
			// it is kept, shown as kept, and stays a finding.
			kept := []itemcore.BrokenLink{}
			for _, bl := range linkResult.BrokenLinks {
				if file, renamed := away[bl.Target]; renamed {
					kept = append(kept, bl)
					if !checkJSON {
						fmt.Printf("  %s %s: kept broken link %s:%s, %s still records %s as its ID\n", ui.Warning.Render("!"), bl.ItemID, bl.LinkType, bl.Target, file, bl.Target)
					}
					continue
				}
				if !checkJSON {
					fmt.Printf("  %s %s: removed broken link %s:%s\n", ui.Success.Render("✓"), bl.ItemID, bl.LinkType, bl.Target)
				}
			}
			if !checkJSON {
				for _, sl := range linkResult.SelfLinks {
					fmt.Printf("  %s %s: removed self-reference in %s link\n", ui.Success.Render("✓"), sl.ItemID, sl.LinkType)
				}
			}

			// Clear the fixed issues from the result
			linkResult.BrokenLinks = kept
			linkResult.SelfLinks = []itemcore.SelfLink{}
		} else if !checkJSON {
			// Report issues without fixing
			for _, bl := range linkResult.BrokenLinks {
				fmt.Printf("  %s %s: broken link %s:%s\n", ui.Danger.Render("✗"), bl.ItemID, bl.LinkType, bl.Target)
			}
			for _, sl := range linkResult.SelfLinks {
				fmt.Printf("  %s %s: self-reference in %s link\n", ui.Danger.Render("✗"), sl.ItemID, sl.LinkType)
			}
		}

		// Cycles cannot be auto-fixed
		if !checkJSON {
			for _, c := range linkResult.Cycles {
				if checkFix {
					fmt.Printf("  %s Cannot auto-fix cycle: %s\n", ui.Warning.Render("!"), integrity.DescribeCycle(c))
				} else {
					fmt.Printf("  %s Circular dependency: %s\n", ui.Danger.Render("✗"), integrity.DescribeCycle(c))
				}
			}
		}

		// Redundant blocking edges: a policy warning, removed by --fix.
		var redundantWarnings []string
		redundant := report.Redundant
		if checkFix && len(redundant) > 0 {
			remove := make([]itemcore.BlockingEdge, 0, len(redundant))
			for _, r := range redundant {
				remove = append(remove, itemcore.BlockingEdge{Blocker: r.From, Waiting: r.To})
			}
			if err := core.RemoveBlockingEdges(remove); err != nil {
				return fmt.Errorf("fixing redundant blocking edges: %w", err)
			}
			fixed += len(redundant)
			if !checkJSON {
				for _, r := range redundant {
					fmt.Printf("  %s removed redundant edge %s\n", ui.Success.Render("✓"), integrity.DescribeEdge(r))
				}
			}
		} else {
			redundantWarnings = report.Texts(integrity.RedundantEdge)
		}

		// Show success if no issues
		if !checkJSON && !linkResult.HasIssues() && fixed == 0 {
			fmt.Printf("  %s No link issues found\n", ui.Success.Render("✓"))
		}

		// === Attachments ===
		// Reported next to the link check because it is the same class of
		// defect: a reference that no longer resolves. Only emitted when a
		// store actually uses attachments, so every existing store's output
		// is unchanged.
		attachmentOrphans := report.Texts(integrity.AttachmentOrphan)
		if !checkJSON && len(attachmentOrphans) > 0 {
			fmt.Println()
			fmt.Println(ui.Bold.Render("Attachments"))
			for _, issue := range attachmentOrphans {
				fmt.Printf("  %s %s\n", ui.Danger.Render("✗"), issue)
			}
		}

		// === Policy checks ===
		var policyWarnings []string
		if len(cfg.Items.RequireFieldsOn) > 0 {
			if !checkJSON {
				fmt.Println()
				fmt.Println(ui.Bold.Render("Policy"))
			}

			policyWarnings = report.Texts(integrity.RequiredField, integrity.CommitNotFound, integrity.CommitUnverified)

			if !checkJSON {
				if len(policyWarnings) == 0 {
					fmt.Printf("  %s Field policy satisfied\n", ui.Success.Render("✓"))
				} else {
					for _, w := range policyWarnings {
						fmt.Printf("  %s %s\n", ui.Warning.Render("!"), w)
					}
				}
			}
		}

		// Redundant blocking edges are policy warnings too. They print without
		// require_fields_on; with it they continue the section above.
		redundantWarnings = append(redundantWarnings, report.Texts(integrity.Parentless)...)
		if len(redundantWarnings) > 0 {
			policyWarnings = append(policyWarnings, redundantWarnings...)
			if !checkJSON {
				if len(cfg.Items.RequireFieldsOn) == 0 {
					fmt.Println()
					fmt.Println(ui.Bold.Render("Policy"))
				}
				for _, w := range redundantWarnings {
					fmt.Printf("  %s %s\n", ui.Warning.Render("!"), w)
				}
			}
		}

		// === Legacy names ===
		// Reported by check only (D06). They never count as issues: not in
		// totalIssues, with or without --strict.
		legacyNames := legacyNameWarnings(resolution, cfg, core.Root())
		legacyNames = append(legacyNames, legacyWorktreeWarnings(cfg, cfg.ConfigDir())...)
		if !checkJSON && len(legacyNames) > 0 {
			fmt.Println()
			fmt.Println(ui.Bold.Render("Legacy names"))
			for _, w := range legacyNames {
				fmt.Printf("  %s %s\n", ui.Warning.Render("!"), w)
			}
		}

		// === Summary ===
		totalIssues := len(configErrors) + linkResult.TotalIssues() + len(attachmentOrphans)
		if checkStrict {
			totalIssues += len(policyWarnings)
		}

		if checkJSON {
			result := checkResult{
				Success:           totalIssues == 0,
				ConfigErrors:      configErrors,
				ItemIssues:        linkResult,
				Fixed:             fixed,
				PolicyWarnings:    policyWarnings,
				AttachmentOrphans: attachmentOrphans,
				LegacyNames:       legacyNames,
			}
			data, _ := json.MarshalIndent(result, "", "  ")
			fmt.Println(string(data))
		} else {
			fmt.Println()
			if totalIssues == 0 && fixed == 0 {
				fmt.Println(ui.Success.Render("All checks passed"))
			} else if totalIssues == 0 && fixed > 0 {
				fmt.Println(ui.Success.Render(fmt.Sprintf("Fixed %d issue(s)", fixed)))
			} else if fixed > 0 {
				// Some issues fixed, some remain (cycles)
				fmt.Println(ui.Warning.Render(fmt.Sprintf("Fixed %d issue(s), %d require manual intervention", fixed, totalIssues)))
			} else if totalIssues == 1 {
				fmt.Println(ui.Danger.Render("1 issue found"))
			} else {
				fmt.Println(ui.Danger.Render(fmt.Sprintf("%d issues found", totalIssues)))
			}
		}

		// Exit with error code if validation failed
		if totalIssues > 0 {
			os.Exit(1)
		}

		return nil
	},
}

func RegisterCheckCmd(root *cobra.Command) {
	checkCmd.Flags().BoolVar(&checkJSON, "json", false, "Output as JSON")
	checkCmd.Flags().BoolVar(&checkFix, "fix", false, "Automatically fix broken links and self-references, and remove redundant blocking edges")
	checkCmd.Flags().BoolVar(&checkStrict, "strict", false, "Count policy warnings as issues (exit 1)")
	root.AddCommand(checkCmd)
}
