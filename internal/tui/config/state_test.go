package config

// state_test.go — the persisted runtime state.

import (
	"testing"

	"github.com/rierek/lif/pkg/testhome"
)

func TestStateLoadMissingFileReturnsZero(t *testing.T) {
	testhome.Set(t, t.TempDir())

	s, err := Load()
	if err != nil {
		t.Fatalf("Load() on a missing file: %v", err)
	}
	if s != (State{}) {
		t.Errorf("Load() = %+v, want zero State", s)
	}
}

func TestStateSaveAndLoadRoundtrip(t *testing.T) {
	testhome.Set(t, t.TempDir())

	want := State{LastSeenVersion: "v1.2.3"}
	if err := Save(want); err != nil {
		t.Fatalf("Save: %v", err)
	}
	got, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if got != want {
		t.Errorf("Load() = %+v, want %+v", got, want)
	}
}
