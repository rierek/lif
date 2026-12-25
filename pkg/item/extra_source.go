package item

import (
	"bytes"
	"fmt"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

// Extra keys belong to the user, so a write that leaves the value of one alone
// writes the text it was read from: 1.10 stays 1.10 and a comment stays. The
// item carries the front matter it was read from (see Item.source), and Render
// takes the text of the unchanged keys from it. It reads the result back and
// encodes values instead when the text does not hold them in its new place.

// extraPart is one extra key as the source of an item holds it.
type extraPart struct {
	key  string
	lead string // the comment lines above the key
	text string // the lines of key and value
}

// yamlBreaks are the characters that end a line in YAML.
const yamlBreaks = "\n\r\u0085\u2028\u2029"

// yamlLine is one line as YAML counts them, with its end.
var yamlLine = regexp.MustCompile("[^" + yamlBreaks + "]*(?:\r\n|[" + yamlBreaks + "])")

// setSource keeps the front matter of data, the bytes that back b, when Render
// needs it: for extra keys, or for a comment at its end.
func (b *Item) setSource(data []byte) {
	source := yamlSource(data)
	text := strings.TrimRight(source, " \t"+yamlBreaks)
	last := strings.TrimLeft(text[max(strings.LastIndexAny(text, yamlBreaks), 0):], yamlBreaks)
	if len(b.Extra) == 0 && !strings.HasPrefix(last, "#") {
		source = ""
	}
	b.source = source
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

// extraParts splits the source of b into its extra keys, in their order, and the
// comment lines at its end. Of a key that stands there twice the last one
// counts, as in Parse. There are no parts when the source cannot be split by
// lines.
func (b *Item) extraParts() (parts []extraPart, tail string) {
	nodes := topLevel([]byte(b.source))
	lines := yamlLine.FindAllString(b.source, -1)
	// commentsAbove is the first line of the comment lines that end above line.
	commentsAbove := func(line, floor int) int {
		first := line
		for i := line - 1; i >= floor; i-- {
			if strings.HasPrefix(lines[i], "#") {
				first = i
			} else if strings.Trim(lines[i], " \t"+yamlBreaks) != "" {
				break
			}
		}
		return first
	}

	lead := 0
	if b.RecordedID != "" {
		lead = 1 // Render writes the "# <id>" line
	}
	for i := 0; i < len(nodes); i += 2 {
		start, next := nodes[i].Line-1, len(lines)
		if i+2 < len(nodes) {
			next = nodes[i+2].Line - 1
		}
		if start < lead || next <= start || next > len(lines) {
			return nil, "" // several keys on one line
		}
		lead = commentsAbove(start, lead)
		end := commentsAbove(next, start+1)
		if end < next && topLevel([]byte(strings.Join(lines[:end], ""))) == nil {
			end = next // no comment but a line of a quoted text
		}
		if key := nodes[i].Value; !knownFrontMatterKeys[key] {
			parts = slices.DeleteFunc(parts, func(p extraPart) bool { return p.key == key })
			parts = append(parts, extraPart{key: key, lead: strings.Join(lines[lead:start], ""), text: strings.Join(lines[start:end], "")})
		}
		lead = end
	}
	if len(nodes) > 0 {
		tail = strings.Join(lines[lead:], "")
	}
	return parts, tail
}

// topLevel returns the keys and values of the mapping that front, the lines of a
// front matter, holds, nil when it holds none.
func topLevel(front []byte) []*yaml.Node {
	var doc yaml.Node
	if yaml.Unmarshal(front, &doc) != nil || len(doc.Content) == 0 || doc.Content[0].Kind != yaml.MappingNode {
		return nil
	}
	return doc.Content[0].Content
}

// renderExtra returns the front matter lines of the extra keys, to stand below
// known, those of the managed fields. The keys of the source keep their order,
// new ones follow sorted by name, and a comment at the end stays there.
func (b *Item) renderExtra(known []byte) ([]byte, error) {
	if b.source != "" {
		parts, tail := b.extraParts()
		read, _, err := parseKeys(fenced([]byte(b.source)))
		if err != nil {
			parts, tail = nil, ""
		}
		unchanged := func(p extraPart) bool {
			value, ok := read[p.key]
			return ok && reflect.DeepEqual(value, b.Extra[p.key])
		}
		// An alias needs the key with its anchor, so all texts are tried
		// together first. If they do not go, each has to read alone.
		alone := func(p extraPart) bool {
			extra, managed, err := parseKeys(fenced([]byte(p.text)))
			value, ok := extra[p.key]
			return err == nil && ok && len(extra) == 1 && len(managed) == 0 && reflect.DeepEqual(value, b.Extra[p.key])
		}
		for _, keep := range []func(extraPart) bool{unchanged, alone} {
			if len(parts) == 0 && tail == "" {
				break
			}
			out, kept, err := b.joinExtra(parts, tail, keep)
			if err != nil {
				return nil, err
			}
			if b.readsBack(known, out, kept) {
				return out, nil
			}
		}
	}
	out, _, err := b.joinExtra(nil, "", nil)
	return out, err
}

// joinExtra writes each extra key, those of parts in their order and with their
// comments, and tail below them. keep says which of them go with their text; kept
// names these.
func (b *Item) joinExtra(parts []extraPart, tail string, keep func(extraPart) bool) (out []byte, kept []string, err error) {
	written := make(map[string]bool, len(b.Extra))
	add := func(key string) error {
		encoded, err := encodeExtra(key, b.Extra[key])
		out = append(out, encoded...)
		return err
	}
	for _, p := range parts {
		if _, ok := b.Extra[p.key]; !ok {
			continue
		}
		written[p.key] = true
		out = append(out, p.lead...)
		if keep(p) {
			out = append(out, p.text...)
			kept = append(kept, p.key)
		} else if err := add(p.key); err != nil {
			return nil, nil, err
		}
	}

	rest := make([]string, 0, len(b.Extra))
	for key := range b.Extra {
		if !written[key] {
			rest = append(rest, key)
		}
	}
	sort.Strings(rest)
	for _, key := range rest {
		if err := add(key); err != nil {
			return nil, nil, err
		}
	}
	return endLine(append(out, tail...)), kept, nil
}

// readsBack reports whether known and extra, the lines of a whole front matter,
// hold every key once: the managed ones as known has them, every extra key of b,
// and those in kept with their value.
func (b *Item) readsBack(known, extra []byte, kept []string) bool {
	front := slices.Concat(known, extra)
	got, managed, err := parseKeys(fenced(front))
	_, want, knownErr := parseKeys(fenced(known))
	return err == nil && knownErr == nil && reflect.DeepEqual(managed, want) && len(got) == len(b.Extra) &&
		len(topLevel(front)) == 2*(len(managed)+len(got)) &&
		!slices.ContainsFunc(kept, func(key string) bool { return !reflect.DeepEqual(got[key], b.Extra[key]) })
}

// fenced puts front, the lines of a front matter, between its delimiters.
func fenced(front []byte) []byte {
	return slices.Concat([]byte("---\n"), endLine(front), []byte("---\n"))
}

// endLine ends front in a newline: the other line ends of YAML do not separate
// it from the delimiter below.
func endLine(front []byte) []byte {
	if len(front) == 0 || front[len(front)-1] == '\n' {
		return front
	}
	return append(slices.Clip(front), '\n')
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
