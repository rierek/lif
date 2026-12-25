package item

import (
	"bytes"
	"fmt"
	"reflect"
	"slices"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

// Extra keys belong to the user, so a write that leaves the value of one alone
// writes the text it was read from: 1.10 stays 1.10 and a comment stays. The
// item carries the front matter it was read from (see Item.source), and Render
// takes from it the text of every key that still reads as the value in Extra.

// extraPart is one extra key as the source of an item holds it.
type extraPart struct {
	key   string
	lead  string // the comment lines above the key
	text  string // the lines of key and value, "" when they do not read alone
	tail  string // the comment lines after the last key of the front matter
	value any    // what text reads as
}

// yamlSource returns the lines between the delimiters of the YAML front matter
// of data, "" when it has none.
func yamlSource(data []byte) string {
	start := -1
	for pos := 0; pos < len(data); {
		end := len(data)
		if i := bytes.IndexByte(data[pos:], '\n'); i >= 0 {
			end = pos + i + 1
		}
		switch line := string(bytes.TrimSpace(data[pos:end])); {
		case start >= 0 && line == "---":
			return string(data[start:pos])
		case start >= 0 || line == "":
		case line == "---" || line == "---yaml":
			start = end
		default:
			return ""
		}
		pos = end
	}
	return ""
}

// extraParts splits the source of b into its extra keys, in their order. Of a
// key that stands there twice the last one counts, as in Parse. nil means that
// the source cannot be split by lines.
func (b *Item) extraParts() []extraPart {
	var doc yaml.Node
	if yaml.Unmarshal([]byte(b.source), &doc) != nil || len(doc.Content) == 0 || doc.Content[0].Kind != yaml.MappingNode {
		return nil
	}
	lines := strings.SplitAfter(b.source, "\n")
	// commentsAbove is the first line of the comment lines that end above line.
	commentsAbove := func(line, floor int) int {
		first := line
		for i := line - 1; i >= floor; i-- {
			if strings.HasPrefix(lines[i], "#") {
				first = i
			} else if strings.TrimSpace(lines[i]) != "" {
				break
			}
		}
		return first
	}

	var parts []extraPart
	lead := 0
	if b.RecordedID != "" {
		lead = 1 // Render writes the "# <id>" line
	}
	nodes := doc.Content[0].Content
	for i := 0; i < len(nodes); i += 2 {
		start, next, last := nodes[i].Line-1, len(lines), i+2 >= len(nodes)
		if !last {
			next = nodes[i+2].Line - 1
		}
		if start < lead || next <= start || next > len(lines) {
			return nil // several keys on one line
		}
		lead = commentsAbove(start, lead)
		end := commentsAbove(next, start+1)
		part := extraPart{key: nodes[i].Value, lead: strings.Join(lines[lead:start], ""), text: strings.Join(lines[start:end], "")}
		if last {
			part.tail = strings.Join(lines[end:], "")
		}
		lead = end
		if knownFrontMatterKeys[part.key] {
			continue
		}
		// An alias of an anchor under another key does not read alone.
		alone, err := parseExtra([]byte("---\n" + part.text + "---\n"))
		value, ok := alone[part.key]
		if err != nil || !ok || len(alone) != 1 {
			part.text = ""
		}
		part.value = value
		parts = slices.DeleteFunc(parts, func(p extraPart) bool { return p.key == part.key })
		parts = append(parts, part)
	}
	return parts
}

// renderExtra returns the front matter lines of the extra keys, to stand below
// known, those of the managed fields. The keys of the source keep their order,
// new ones follow sorted by name.
func (b *Item) renderExtra(known []byte) ([]byte, error) {
	if len(b.Extra) == 0 {
		return nil, nil
	}
	parts := b.extraParts()
	out, kept, err := b.joinExtra(parts)
	if err == nil && len(kept) > 0 && !b.readsBack(slices.Concat(known, out), kept) {
		// The text of a key read alone, but not in its place.
		out, _, err = b.joinExtra(nil)
	}
	return out, err
}

// joinExtra writes each extra key, from its text in parts when that still holds
// the value; kept names the keys written that way.
func (b *Item) joinExtra(parts []extraPart) (out []byte, kept []string, err error) {
	written := make(map[string]bool, len(b.Extra))
	for _, p := range parts {
		value, ok := b.Extra[p.key]
		if !ok {
			continue
		}
		written[p.key] = true
		out = append(out, p.lead...)
		if p.text != "" && reflect.DeepEqual(value, p.value) {
			out = append(out, p.text...)
			kept = append(kept, p.key)
		} else {
			encoded, err := encodeExtra(p.key, value)
			if err != nil {
				return nil, nil, err
			}
			out = append(out, encoded...)
		}
		out = append(out, p.tail...)
	}

	rest := make([]string, 0, len(b.Extra)-len(written))
	for key := range b.Extra {
		if !written[key] {
			rest = append(rest, key)
		}
	}
	sort.Strings(rest)
	for _, key := range rest {
		encoded, err := encodeExtra(key, b.Extra[key])
		if err != nil {
			return nil, nil, err
		}
		out = append(out, encoded...)
	}
	return out, kept, nil
}

// readsBack reports whether front, the lines of a whole front matter, holds
// every extra key of b, and those in kept with their value.
func (b *Item) readsBack(front []byte, kept []string) bool {
	extra, err := parseExtra(slices.Concat([]byte("---\n"), front, []byte("---\n")))
	return err == nil && len(extra) == len(b.Extra) && !slices.ContainsFunc(kept, func(key string) bool {
		return !reflect.DeepEqual(extra[key], b.Extra[key])
	})
}

// encodeExtra is one extra key as front matter lines.
func encodeExtra(key string, value any) ([]byte, error) {
	var keyNode, valueNode yaml.Node
	if err := keyNode.Encode(yamlString(key)); err != nil {
		return nil, fmt.Errorf("encoding extra key %q: %w", key, err)
	}
	if err := valueNode.Encode(yamlValue(value, false)); err != nil {
		return nil, fmt.Errorf("encoding extra value for key %q: %w", key, err)
	}
	out, err := yaml.Marshal(&yaml.Node{Kind: yaml.MappingNode, Tag: "!!map", Content: []*yaml.Node{&keyNode, &valueNode}})
	if err != nil {
		return nil, fmt.Errorf("marshaling extra key %q: %w", key, err)
	}
	return out, nil
}
