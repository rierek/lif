package config

import (
	"errors"
	"fmt"

	"gopkg.in/yaml.v3"
)

const (
	maxYAML     = 1 << 20 // bytes of a file: its nodes take a few hundred times as much
	maxYAMLKeys = 1000    // keys of one mapping
)

// ParseYAML returns the first document of a file that can come with a pull, a
// zero node when there is none.
//
// The decoder of yaml.v3 compares each key of a mapping with every later one and
// keeps a text for each equal pair: 40 KB of equal keys use up the memory of a
// computer. So such a file becomes a node first, and is refused here.
func ParseYAML(data []byte) (*yaml.Node, error) {
	if len(data) > maxYAML {
		return nil, errors.New("the file is larger than 1 MiB")
	}
	doc := new(yaml.Node)
	if err := yaml.Unmarshal(data, doc); err != nil {
		return nil, err
	}
	return doc, checkKeys(doc)
}

// DecodeYAML is yaml.Unmarshal for a file that ParseYAML accepts.
func DecodeYAML(data []byte, into any) error {
	doc, err := ParseYAML(data)
	if err != nil || doc.Kind == 0 {
		return err
	}
	return doc.Decode(into)
}

func checkKeys(n *yaml.Node) error {
	if n.Kind == yaml.MappingNode {
		// What the decoder takes for the same key.
		type key struct {
			kind  yaml.Kind
			value string
		}
		lines := make(map[key]int)
		for i := 0; i+1 < len(n.Content); i += 2 {
			k := n.Content[i]
			if first, repeated := lines[key{k.Kind, k.Value}]; repeated {
				return fmt.Errorf("yaml: line %d: mapping key %#v already defined at line %d", k.Line, k.Value, first)
			}
			if len(lines) == maxYAMLKeys {
				return fmt.Errorf("yaml: line %d: more than %d keys in one mapping", k.Line, maxYAMLKeys)
			}
			lines[key{k.Kind, k.Value}] = k.Line
		}
	}
	for _, child := range n.Content {
		if err := checkKeys(child); err != nil {
			return err
		}
	}
	return nil
}
