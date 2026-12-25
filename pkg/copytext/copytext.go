// Package copytext renders an item as the text a person copies for an agent or
// a chat. The TUI yank and the GraphQL copyText query (the web UI's Copy) both
// read it, so they give the same text.
//
// The front matter comes from item.Render, never a hand-picked field list, so
// every field the file carries (Extra, created/updated, order, ...) is copied.
package copytext

import (
	"fmt"
	"strings"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// Format selects what Text renders.
type Format int

const (
	// Full is the item file as on disk, plus a "## Children" table when there
	// are children (TUI "yy").
	Full Format = iota
	// Meta is the front matter alone, as `lif show --meta` pipes it ("ym").
	Meta
	// TOC is the front matter plus the body's heading outline ("yt").
	TOC
	// Line is one "ID - Title" line ("yi").
	Line
	// List is the Line plus one "  +-- ID - Title" line per child ("yl").
	List
	// ListFull is the List, then the file of the item and of each child, each
	// under one "## ID - Title" heading ("yf").
	ListFull
)

// Text renders it in format f. children are the direct children the text names,
// in sibling order: every one for Full, those the reader's view keeps for List
// and ListFull; the other formats ignore them. cfg gives the priority an item
// without one counts as.
func Text(cfg *config.Config, f Format, it *item.Item, children []*item.Item) (string, error) {
	switch f {
	case Line:
		return line(it), nil
	case List, ListFull:
		var out strings.Builder
		out.WriteString(line(it))
		for _, c := range children {
			out.WriteString("  +-- " + line(c))
		}
		if f == List {
			return out.String(), nil
		}
		for _, one := range append([]*item.Item{it}, children...) {
			content, err := file(one)
			if err != nil {
				return "", err
			}
			out.WriteString("\n## " + line(one) + "\n" + strings.TrimRight(content, "\n") + "\n")
		}
		return out.String(), nil
	}

	source := it
	if f != Full {
		source = it.Clone()
		source.Body = ""
	}
	text, err := file(source)
	if err != nil {
		return "", err
	}
	if f != Full {
		text = stripFrontMatterFence(text)
	}
	section := func(title, body string) string {
		return strings.TrimRight(text, "\n") + "\n\n## " + title + "\n\n" + body
	}
	switch f {
	case Full:
		if len(children) > 0 {
			return section("Children", table(cfg.Sorter().DefaultPriority(), children)), nil
		}
	case TOC:
		if toc := bodyTOC(it.Body); toc != "" {
			return section("TOC", toc), nil
		}
	}
	return text, nil
}

func line(it *item.Item) string { return it.ID + " - " + it.Title + "\n" }

func file(it *item.Item) (string, error) {
	content, err := it.Render()
	if err != nil {
		return "", fmt.Errorf("render item %s: %w", it.ID, err)
	}
	return string(content), nil
}

// stripFrontMatterFence drops the opening and closing "---" lines of a
// rendered front matter block, leaving only the key: value lines.
func stripFrontMatterFence(s string) string {
	s = strings.TrimSpace(s)
	s = strings.TrimPrefix(s, "---\n")
	s = strings.TrimSuffix(s, "\n---")
	return s + "\n"
}

// bodyTOC returns the ATX headings of a Markdown body as a nested list, one
// two-space indent per level below the shallowest heading. Lines inside
// fenced code blocks (``` or ~~~) are not headings.
func bodyTOC(body string) string {
	type heading struct {
		level int
		text  string
	}
	var hs []heading
	minLevel := 7
	fence := ""
	for _, line := range strings.Split(body, "\n") {
		trimmed := strings.TrimSpace(line)
		if fence != "" {
			if strings.HasPrefix(trimmed, fence) {
				fence = ""
			}
			continue
		}
		if strings.HasPrefix(trimmed, "```") || strings.HasPrefix(trimmed, "~~~") {
			fence = trimmed[:3]
			continue
		}
		level := len(trimmed) - len(strings.TrimLeft(trimmed, "#"))
		if level == 0 || level > 6 || (len(trimmed) > level && trimmed[level] != ' ') {
			continue
		}
		text := strings.TrimSpace(strings.TrimRight(strings.TrimSpace(trimmed[level:]), "#"))
		if text == "" {
			continue
		}
		hs = append(hs, heading{level, text})
		minLevel = min(minLevel, level)
	}
	var out strings.Builder
	for _, h := range hs {
		fmt.Fprintf(&out, "%s- %s\n", strings.Repeat("  ", h.level-minLevel), h.text)
	}
	return out.String()
}

// table renders children as a Markdown table: ID | Type | Status | Prio | Title.
func table(defaultPriority string, children []*item.Item) string {
	var out strings.Builder
	out.WriteString("| ID | Type | Status | Prio | Title |\n|---|---|---|---|---|\n")
	for _, c := range children {
		priority := c.Priority
		if priority == "" {
			priority = defaultPriority
		}
		fmt.Fprintf(&out, "| %s | %s | %s | %s | %s |\n", c.ID, c.Type, c.Status, priority, cell(c.Title))
	}
	return out.String()
}

// cell collapses newlines and escapes pipes for a Markdown table cell.
func cell(s string) string {
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.ReplaceAll(s, "|", "\\|")
	return strings.TrimSpace(s)
}
