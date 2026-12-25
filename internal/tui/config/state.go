package config

// state.go — lif tui's persisted runtime state, in the same ~/.config/lif/tui/
// directory as config.yaml.

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

// State is the persisted CLI/TUI runtime state (JSON, ~/.config/lif/tui/
// state.json).
type State struct {
	// LastSeenVersion mirrors devd DD2-273 -- reserved, unused today.
	LastSeenVersion string `json:"last_seen_version,omitempty"`
}

func statePath() (string, error) {
	dir, err := configDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "state.json"), nil
}

// Load reads the State. A missing file returns a zero State without error
// (Port devd Load's own contract).
func Load() (State, error) {
	data, err := readUserFile("state.json")
	if errors.Is(err, fs.ErrNotExist) {
		return State{}, nil
	}
	if err != nil {
		return State{}, err
	}
	var s State
	if err := json.Unmarshal(data, &s); err != nil {
		return State{}, err
	}
	return s, nil
}

// Save writes the State (creates ~/.config/lif/tui if missing).
func Save(s State) error {
	path, err := statePath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(path, data)
}
