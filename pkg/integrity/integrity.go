// Package integrity holds the rules of `lif check`: what is wrong in a store and
// its configuration. The CLI and the API judge with it, so no client has a rule
// of its own. It only reads; --fix stays with the caller.
package integrity

import (
	"cmp"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"github.com/rierek/lif/internal/gitutil"
	"github.com/rierek/lif/internal/ui" // the theme and tone names a configured one is judged against
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// Rule is the stable name of one check. Names are part of the API: add new ones,
// do not rename.
type Rule = string

// The rules on the configuration and on the fields of items.
const (
	DefaultType       Rule = "default-type"
	UnknownType       Rule = "unknown-type"
	UnknownStatus     Rule = "unknown-status"
	UnknownPriority   Rule = "unknown-priority"
	InvalidTag        Rule = "invalid-tag"
	InvalidParent     Rule = "invalid-parent"
	FileIDMismatch    Rule = "file-id-mismatch"
	DuplicateID       Rule = "duplicate-id"
	DefaultEffort     Rule = "default-effort"
	Theme             Rule = "theme"
	DefaultPriority   Rule = "default-priority"
	DefaultTags       Rule = "default-tags"
	StatusColor       Rule = "status-color"
	TypeColor         Rule = "type-color"
	PrefixConsistency Rule = "prefix-consistency"
)

// UnreadableFile is an item file a running server could not read.
const UnreadableFile Rule = "unreadable-file"

// The rules on links and attachments.
const (
	BrokenLink       Rule = "broken-link"
	SelfLink         Rule = "self-link"
	Cycle            Rule = "cycle"
	AttachmentOrphan Rule = "attachment-orphan"
)

// The policy rules. Their findings are warnings.
const (
	RequiredField    Rule = "required-field"
	CommitNotFound   Rule = "commit-not-found"
	CommitUnverified Rule = "commit-unverified"
	RedundantEdge    Rule = "redundant-edge"
	Parentless       Rule = "parentless"
)

// ConfigRules are the rules `lif check` reports under Configuration.
var ConfigRules = []Rule{
	DefaultType, UnknownType, UnknownStatus, UnknownPriority, InvalidTag, InvalidParent, FileIDMismatch, DuplicateID,
	DefaultEffort, Theme, DefaultPriority, DefaultTags, StatusColor, TypeColor, PrefixConsistency,
}

// Finding is one broken rule.
type Finding struct {
	Rule Rule
	// ItemIDs are the items concerned; empty for a finding on the configuration
	// or on the store as a whole.
	ItemIDs []string
	Text    string
	// Fixable says that `lif check --fix` repairs it.
	Fixable bool
	// Warning marks a policy finding: `lif check` fails on it only with --strict.
	Warning bool
	// Field names what holds the bad value and Value is that value, both "" for
	// a rule that has none: the front-matter field (status, type, priority,
	// tags, parent, blocking, blocked_by, id, the commit field), the
	// configuration key, or the links a cycle runs over.
	Field, Value string
	// Via are items in path order: of a cycle all of them, of a redundant edge
	// those between its two ends.
	Via []string
	// File is the file or directory concerned, relative to its store, or the
	// name of the config file for a finding on the configuration.
	File string
	// Reason says why an unreadable file cannot be read, ConflictLine is the
	// line of its first Git conflict marker (0 without one) and Worktree names
	// the worktree that holds it ("" for the main store).
	Reason       string
	ConflictLine int
	Worktree     string
	// Items describes every stored item ItemIDs and Via name.
	Items []ItemRef
}

// ItemRef is what a client needs to name an item it may not hold.
type ItemRef struct {
	ID       string
	Title    string
	Archived bool
}

// Report is the outcome of one check.
type Report struct {
	// Findings in the order `lif check` reports them; items by ID within a rule
	// group.
	Findings []Finding
	// Links and Redundant are the structured forms behind the link and the
	// redundant-edge findings.
	Links     *itemcore.LinkCheckResult
	Redundant []item.RedundantEdge
}

// Texts returns the text of every finding of one of the rules, in report order.
func (r Report) Texts(rules ...Rule) []string {
	var out []string
	for _, f := range r.Findings {
		if slices.Contains(rules, f.Rule) {
			out = append(out, f.Text)
		}
	}
	return out
}

// IssueCount is the number of findings that make `lif check` fail.
func (r Report) IssueCount() int { return len(r.Findings) - r.WarningCount() }

// WarningCount is the number of policy findings.
func (r Report) WarningCount() int {
	n := 0
	for _, f := range r.Findings {
		if f.Warning {
			n++
		}
	}
	return n
}

// Check judges the store of core under cfg. Commit hashes are looked up in the
// git repository at repoDir; "" says that they lie in another one, so they stay
// unverified.
func Check(core *itemcore.Core, cfg *config.Config, repoDir string) Report {
	items := core.All()
	slices.SortFunc(items, func(a, b *item.Item) int { return strings.Compare(a.ID, b.ID) })

	var r Report
	r.unreadableFiles(core.UnreadableFiles(), items)
	r.defaultType(cfg)
	r.unknownTypes(cfg, items)
	r.itemFields(cfg, items)
	r.fileIDs(items, cfg.AllowedPrefixes())
	r.duplicateIDs(core.DuplicateIDs())
	r.settings(cfg)
	if msg := core.ValidatePrefixConsistency(); msg != "" {
		r.add(PrefixConsistency, "prefix consistency: "+msg)
	}
	r.links(core.CheckAllLinks(), itemcore.RenamedAwayIDs(items, cfg.AllowedPrefixes()))
	r.attachments(core)
	r.requiredFields(cfg, items, repoDir)
	r.redundantEdges(items)
	r.parentless(cfg, items)
	r.nameConfigFile(cfg)
	r.describeItems(items)
	return r
}

// nameConfigFile says on each finding of the configuration which file holds it:
// those are the findings that name neither an item nor a file.
func (r *Report) nameConfigFile(cfg *config.Config) {
	if cfg == nil || cfg.ConfigFile() == "" {
		return
	}
	for i := range r.Findings {
		// Skipped commit verification is about the repository, not about a setting.
		if f := &r.Findings[i]; len(f.ItemIDs) == 0 && f.File == "" && f.Rule != CommitUnverified {
			f.File = filepath.Base(cfg.ConfigFile())
		}
	}
}

// add appends a finding and returns it for its structured values, valid until
// the next append.
func (r *Report) add(rule Rule, text string, itemIDs ...string) *Finding {
	r.Findings = append(r.Findings, Finding{Rule: rule, Text: text, ItemIDs: itemIDs})
	return &r.Findings[len(r.Findings)-1]
}

func (r *Report) warn(rule Rule, text string, itemIDs ...string) *Finding {
	f := r.add(rule, text, itemIDs...)
	f.Warning = true
	return f
}

func (f *Finding) set(field, value string) { f.Field, f.Value = field, value }

// describeItems fills Items of every finding from the items already read.
func (r *Report) describeItems(items []*item.Item) {
	if len(r.Findings) == 0 {
		return
	}
	byID := make(map[string]*item.Item, len(items))
	for _, b := range items {
		byID[b.ID] = b
	}
	for i := range r.Findings {
		f := &r.Findings[i]
		for _, id := range slices.Concat(f.ItemIDs, f.Via) {
			b := byID[id]
			if b == nil || slices.ContainsFunc(f.Items, func(ref ItemRef) bool { return ref.ID == id }) {
				continue
			}
			f.Items = append(f.Items, ItemRef{ID: id, Title: b.Title, Archived: itemcore.IsArchivedPath(b.Path)})
		}
	}
}

// unreadableFiles reports the item files the store could not read. A command
// fails on such a file while it loads the store; a running server goes on with
// the state it had.
func (r *Report) unreadableFiles(files []itemcore.UnreadableFile, items []*item.Item) {
	for _, u := range files {
		name := u.File
		if u.Worktree != "" {
			name += " in worktree " + u.Worktree
		}
		var ids []string
		if slices.ContainsFunc(items, func(b *item.Item) bool { return b.ID == u.ID }) {
			ids = []string{u.ID}
		}
		f := r.add(UnreadableFile, fmt.Sprintf("%s cannot be read: %s", name, u.Reason), ids...)
		f.File, f.Reason, f.ConflictLine, f.Worktree = u.File, u.Reason, u.ConflictLine, u.Worktree
	}
}

func (r *Report) defaultType(cfg *config.Config) {
	if t := cfg.GetDefaultType(); t != "" && !cfg.IsValidType(t) {
		r.add(DefaultType, fmt.Sprintf("default_type '%s' is not a valid type", t)).set("default_type", t)
	}
}

// unknownTypes reports the items whose type the configuration does not carry. A
// config edit or a profile switch can leave such items behind.
func (r *Report) unknownTypes(cfg *config.Config, items []*item.Item) {
	for _, b := range items {
		if b.Type != "" && !cfg.IsValidType(b.Type) {
			r.add(UnknownType, fmt.Sprintf("item %s carries type '%s', which the configuration does not define", b.ID, b.Type), b.ID).set("type", b.Type)
		}
	}
}

// itemFields reports what a hand-edited Markdown file can get wrong and no
// command would have accepted: a parent of the wrong rank, an unknown status or
// priority, a tag that breaks the tag rules. A missing parent is left to the
// link check.
func (r *Report) itemFields(cfg *config.Config, items []*item.Item) {
	byID := make(map[string]*item.Item, len(items))
	for _, b := range items {
		byID[b.ID] = b
	}
	for _, b := range items {
		if b.Status != "" && !cfg.IsValidStatus(b.Status) {
			r.add(UnknownStatus, fmt.Sprintf("item %s carries unknown status '%s'", b.ID, b.Status), b.ID).set("status", b.Status)
		}
		if !cfg.IsValidPriority(b.Priority) {
			r.add(UnknownPriority, fmt.Sprintf("item %s carries unknown priority '%s'", b.ID, b.Priority), b.ID).set("priority", b.Priority)
		}
		for _, tag := range b.Tags {
			if err := item.ValidateTag(tag); err != nil {
				r.add(InvalidTag, fmt.Sprintf("item %s carries invalid tag '%s': %v", b.ID, tag, err), b.ID).set("tags", tag)
			}
		}
		// A loop of parents is one finding of the link check; the rank of its links is no second one.
		if p, ok := byID[b.Parent]; ok && cfg.IsValidType(b.Type) && cfg.IsValidType(p.Type) &&
			!itemcore.IsValidParent(cfg, b.Type, p.Type) && !inParentLoop(byID, b) {
			r.add(InvalidParent, fmt.Sprintf("item %s (%s) cannot sit under parent %s (%s): %s",
				b.ID, b.Type, p.ID, p.Type, parentRuleHint(cfg, b.Type)), b.ID, p.ID).set("parent", p.ID)
		}
	}
}

// inParentLoop reports whether the parents of b lead back to it.
func inParentLoop(byID map[string]*item.Item, b *item.Item) bool {
	seen := make(map[*item.Item]bool)
	for p := byID[b.Parent]; p != nil && !seen[p]; p = byID[p.Parent] {
		if p == b {
			return true
		}
		seen[p] = true
	}
	return false
}

// parentRuleHint names what the configuration allows as parent for a type.
func parentRuleHint(cfg *config.Config, itemType string) string {
	t := cfg.GetType(itemType)
	if t == nil || t.Parents == nil {
		return "parent must rank higher"
	}
	if len(t.Parents) == 0 {
		return "this type has no parent"
	}
	return "allowed parent types: " + strings.Join(t.Parents, ", ")
}

// fileIDs reports every item whose file name gives another ID than the
// "# <id>" line inside the file records (see itemcore.HandRenamed; prefixes are
// the allowed prefixes). The usual cause is a file renamed by hand: the file
// name wins, so the item answers to the new ID and every link to the recorded
// one no longer resolves. Each finding names the file, both IDs and the items
// whose links now dangle. A file that records the ID of another loaded item is a
// copy; its finding lists no dangling links.
func (r *Report) fileIDs(items []*item.Item, prefixes []string) {
	away := itemcore.RenamedAwayIDs(items, prefixes)
	for _, b := range itemcore.HandRenamed(items, prefixes) {
		msg := fmt.Sprintf("item %s: file name %s gives ID %s but the file records ID %s (renamed by hand? rename it back; lif rename changes an ID together with its links)",
			b.ID, filepath.Base(b.Path), b.ID, b.RecordedID)
		if _, renamed := away[b.RecordedID]; renamed {
			if dangling := linksTo(items, b.RecordedID); len(dangling) > 0 {
				msg += fmt.Sprintf("; links to %s dangle: %s", b.RecordedID, strings.Join(dangling, ", "))
			}
		}
		f := r.add(FileIDMismatch, msg, b.ID)
		f.set("id", b.RecordedID)
		f.File = b.Path
	}
}

// linksTo lists the links that point at id, as "<item> <link type>", sorted.
func linksTo(items []*item.Item, id string) []string {
	var out []string
	for _, b := range items {
		if b.Parent == id {
			out = append(out, b.ID+" parent")
		}
		if b.IsBlocking(id) {
			out = append(out, b.ID+" blocking")
		}
		if b.IsBlockedBy(id) {
			out = append(out, b.ID+" blocked_by")
		}
	}
	slices.Sort(out)
	return out
}

// duplicateIDs reports each ID that several files carry. Only one of the files
// answers to the ID; the others are invisible to every command.
func (r *Report) duplicateIDs(dups map[string][]string) {
	ids := make([]string, 0, len(dups))
	for id := range dups {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	for _, id := range ids {
		paths := slices.Clone(dups[id])
		slices.Sort(paths)
		r.add(DuplicateID, fmt.Sprintf("ID %s is carried by %d files: %s (give all but one a new ID with lif rename)",
			id, len(paths), strings.Join(paths, ", ")), id)
	}
}

// settings judges the configured values no write checks.
func (r *Report) settings(cfg *config.Config) {
	if effort := cfg.GetDefaultEffort(); effort != "" && !config.IsValidEffortLevel(effort) {
		r.add(DefaultEffort, fmt.Sprintf("agent.default_effort '%s' is not valid (use low, medium, high, or max)", effort)).set("agent.default_effort", effort)
	}
	// The renderer falls back to the default on an unknown theme, so this is the
	// only place a typo in display.theme becomes visible.
	if cfg != nil && !ui.IsValidTheme(cfg.GetTheme()) {
		r.add(Theme, fmt.Sprintf("unknown display.theme '%s': expected latte, frappe, macchiato or mocha", cfg.GetTheme())).set("display.theme", cfg.GetTheme())
	}
	if p := cfg.GetDefaultPriority(); !cfg.IsValidPriority(p) {
		r.add(DefaultPriority, fmt.Sprintf("default_priority '%s' is not a known priority", p)).set("default_priority", p)
	}
	for _, tag := range cfg.GetDefaultTags() {
		if err := item.ValidateTag(tag); err != nil {
			r.add(DefaultTags, fmt.Sprintf("default_tags entry '%s' is not valid: %v", tag, err)).set("default_tags", tag)
		}
	}
	// The merged lists, not the built-in ones, so that a configured colour is
	// judged. An empty colour means "the muted default", not an invalid one.
	for _, s := range cfg.StatusList() {
		if s.Color != "" && !ui.IsValidColor(s.Color) {
			r.add(StatusColor, fmt.Sprintf("invalid color '%s' for status '%s'", s.Color, s.Name)).set("statuses.color", s.Color)
		}
	}
	for _, t := range cfg.TypeList() {
		if t.Color != "" && !ui.IsValidColor(t.Color) {
			r.add(TypeColor, fmt.Sprintf("invalid color '%s' for type '%s'", t.Color, t.Name)).set("types.color", t.Color)
		}
	}
}

// links turns the link check of the core into findings. A broken link to an ID
// that a renamed file still records (away) is kept by --fix.
func (r *Report) links(res *itemcore.LinkCheckResult, away map[string]string) {
	// The core walks a map: order what it found.
	slices.SortFunc(res.BrokenLinks, func(a, b itemcore.BrokenLink) int {
		return cmp.Or(strings.Compare(a.ItemID, b.ItemID), strings.Compare(a.LinkType, b.LinkType), strings.Compare(a.Target, b.Target))
	})
	slices.SortFunc(res.SelfLinks, func(a, b itemcore.SelfLink) int {
		return cmp.Or(strings.Compare(a.ItemID, b.ItemID), strings.Compare(a.LinkType, b.LinkType))
	})
	r.Links = res
	for _, l := range res.BrokenLinks {
		_, renamed := away[l.Target]
		f := r.add(BrokenLink, fmt.Sprintf("%s: broken link %s:%s", l.ItemID, l.LinkType, l.Target), l.ItemID)
		f.set(l.LinkType, l.Target)
		f.Fixable = !renamed
	}
	for _, l := range res.SelfLinks {
		f := r.add(SelfLink, fmt.Sprintf("%s: self-reference in %s link", l.ItemID, l.LinkType), l.ItemID)
		f.set(l.LinkType, l.ItemID)
		f.Fixable = true
	}
	for _, c := range res.Cycles {
		// The path closes on its first item; name each item once.
		path := c.Path[:len(c.Path)-1]
		f := r.add(Cycle, "Circular dependency: "+DescribeCycle(c), slices.Sorted(slices.Values(path))...)
		f.Field, f.Via = c.LinkType, path
	}
}

// DescribeCycle names the path of a cycle, the links it runs over and, for a
// cycle through the hierarchy, why it is one (itemcore.Cycle.Note).
func DescribeCycle(c itemcore.Cycle) string {
	via := c.LinkType
	if note := c.Note(); note != "" {
		via += ": " + note
	}
	return fmt.Sprintf("%s (via %s)", strings.Join(c.Path, " → "), via)
}

// attachments reports each attachment directory whose item no longer resolves.
// A read error is a finding too: an unreadable directory would otherwise hide
// the drift.
func (r *Report) attachments(core *itemcore.Core) {
	orphans, err := core.OrphanAttachments()
	if err != nil {
		r.add(AttachmentOrphan, fmt.Sprintf("cannot read %s: %v", itemcore.AttachmentsDir, err)).File = itemcore.AttachmentsDir
		return
	}
	for _, id := range orphans {
		dir := itemcore.AttachmentsDir + "/" + id
		r.add(AttachmentOrphan, fmt.Sprintf("%s has no item %s", dir, id)).File = dir
	}
}

// requiredFields applies require_fields_on: the fields a status asks for, and
// that a recorded commit hash exists.
func (r *Report) requiredFields(cfg *config.Config, items []*item.Item, repoDir string) {
	if len(cfg.Items.RequireFieldsOn) == 0 {
		return
	}
	commitField := cfg.GetCommitField()
	type commitRef struct{ itemID, sha string }
	var refs []commitRef
	var shas []string
	seen := make(map[string]bool)
	for _, b := range items {
		if fields := cfg.RequiredFieldsFor(b.Status); len(fields) > 0 {
			if missing := itemcore.MissingRequiredFields(b, fields); len(missing) > 0 {
				keys := strings.Join(missing, ", ")
				r.warn(RequiredField, fmt.Sprintf("%s: status %q missing required field(s): %s", b.ID, b.Status, keys), b.ID).set(keys, b.Status)
			}
		}
		if sha, ok := b.Extra[commitField].(string); ok && sha != "" {
			refs = append(refs, commitRef{b.ID, sha})
			if !seen[sha] {
				seen[sha] = true
				shas = append(shas, sha)
			}
		}
	}
	if len(shas) == 0 {
		return
	}
	if repoDir == "" {
		r.warn(CommitUnverified, "commit verification skipped (the commits lie in another repository than the store)")
		return
	}
	exist, ok := gitutil.CommitsExist(repoDir, shas)
	if !ok {
		r.warn(CommitUnverified, "commit verification skipped (not a git repository)")
		return
	}
	for _, ref := range refs {
		if !exist[ref.sha] {
			r.warn(CommitNotFound, fmt.Sprintf("%s: commit %s not found in this repository", ref.itemID, ref.sha), ref.itemID).set(commitField, ref.sha)
		}
	}
}

// redundantEdges reports the blocking links whose order already holds through
// others, judged over the whole store.
func (r *Report) redundantEdges(items []*item.Item) {
	exists := make(map[string]bool, len(items))
	for _, b := range items {
		exists[b.ID] = true
	}
	var edges []item.Edge
	for _, b := range items {
		for _, to := range b.Blocking {
			if exists[to] {
				edges = append(edges, item.Edge{From: b.ID, To: to})
			}
		}
		for _, from := range b.BlockedBy {
			if exists[from] {
				edges = append(edges, item.Edge{From: from, To: b.ID})
			}
		}
	}
	r.Redundant = item.RedundantEdges(edges)
	for _, e := range r.Redundant {
		f := r.warn(RedundantEdge, "redundant edge "+DescribeEdge(e), e.From, e.To)
		f.Fixable, f.Via = true, e.Via
	}
}

// DescribeEdge names a redundant edge and the path through which it still holds:
// "A → B (holds via X)", with the intermediates joined by " → ".
func DescribeEdge(e item.RedundantEdge) string {
	return fmt.Sprintf("%s → %s (holds via %s)", e.From, e.To, strings.Join(e.Via, " → "))
}

// parentless reports every item without a parent whose type carries a non-empty
// parents list. A warning only: writes never require a parent.
func (r *Report) parentless(cfg *config.Config, items []*item.Item) {
	for _, b := range items {
		if b.Parent != "" {
			continue
		}
		if t := cfg.GetType(b.Type); t != nil && len(t.Parents) > 0 {
			r.warn(Parentless, fmt.Sprintf("%s: %s has no parent (allowed parent types: %s)", b.ID, b.Type, strings.Join(t.Parents, ", ")), b.ID).Field = "parent"
		}
	}
}
