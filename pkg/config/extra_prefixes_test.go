package config

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestLoadExtraPrefixes(t *testing.T) {
	write := func(t *testing.T, body string) string {
		t.Helper()
		configPath := filepath.Join(t.TempDir(), ConfigFileName)
		if err := os.WriteFile(configPath, []byte(body), 0644); err != nil {
			t.Fatalf("WriteFile error = %v", err)
		}
		return configPath
	}

	t.Run("valid list is loaded, primary first", func(t *testing.T) {
		cfg, err := Load(write(t, "lif:\n  prefix: lif-\n  extra_prefixes: [kit-]\n"))
		if err != nil {
			t.Fatalf("Load() error = %v", err)
		}
		if got, want := cfg.AllowedPrefixes(), []string{"lif-", "kit-"}; !slices.Equal(got, want) {
			t.Errorf("AllowedPrefixes() = %q, want %q", got, want)
		}
	})

	for _, tc := range []struct{ name, list, want string }{
		{"invalid entry", "[kit--x]", `lif.extra_prefixes: invalid prefix "kit--x"`},
		{"repeats primary", "[lif-]", `lif.extra_prefixes repeats the primary prefix "lif-"`},
		{"listed twice", "[kit-, kit-]", `lif.extra_prefixes lists "kit-" twice`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := Load(write(t, "lif:\n  prefix: lif-\n  extra_prefixes: "+tc.list+"\n"))
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("Load() error = %v, want it to contain %q", err, tc.want)
			}
		})
	}

	t.Run("save keeps the list", func(t *testing.T) {
		dir := t.TempDir()
		cfg := &Config{Items: ItemsConfig{Prefix: "lif-", ExtraPrefixes: []string{"kit-", "ops-"}, IDLength: 4}}
		cfg.SetConfigDir(dir)
		if err := cfg.Save(dir); err != nil {
			t.Fatalf("Save() error = %v", err)
		}
		loaded, err := Load(filepath.Join(dir, ConfigFileName))
		if err != nil {
			t.Fatalf("Load() error = %v", err)
		}
		if !slices.Equal(loaded.Items.ExtraPrefixes, []string{"kit-", "ops-"}) {
			t.Errorf("ExtraPrefixes = %q after Save/Load", loaded.Items.ExtraPrefixes)
		}
	})
}

func TestPrefixOf(t *testing.T) {
	cfg := &Config{Items: ItemsConfig{Prefix: "lif-", ExtraPrefixes: []string{"lif-kit-"}}}
	if p, ok := cfg.PrefixOf("lif-kit-ab"); !ok || p != "lif-kit-" {
		t.Errorf("PrefixOf(lif-kit-ab) = %q, %v; want the longest match lif-kit-", p, ok)
	}
	if p, ok := cfg.PrefixOf("lif-ab"); !ok || p != "lif-" {
		t.Errorf("PrefixOf(lif-ab) = %q, %v; want lif-", p, ok)
	}

	empty := &Config{}
	if p, ok := empty.PrefixOf("abcd"); ok || p != "" {
		t.Errorf("PrefixOf with empty primary = %q, %v; want \"\", false", p, ok)
	}
}
