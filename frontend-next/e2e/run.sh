#!/usr/bin/env bash
# Runs the e2e suite. Everything a run builds or writes lives in its own temporary
# folder, so two runs at once (two shells, two worktrees) do not touch each other.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

RUN_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lif-e2e-run-XXXXXX")"
# A failed run keeps its traces and screenshots in test-results/<run>.
finish() {
  local code=$?
  if [ "$code" -ne 0 ] && [ -d "$RUN_DIR/results" ]; then
    mkdir -p "$APP_DIR/test-results" && cp -r "$RUN_DIR/results" "$APP_DIR/test-results/$(basename "$RUN_DIR")"
  fi
  rm -rf "$RUN_DIR"
}
trap finish EXIT

# Build the app into the run folder; lif-serve serves it with --ui-dir (no embed needed).
# The served folder holds no Vite manifest (build.manifest is off).
# --bypass-lock: the outDir is this run's own, so a second run in the same worktree must not wait for the first.
(cd "$APP_DIR" && pnpm build --outDir "$RUN_DIR/ui" --emptyOutDir --bypass-lock)
[ ! -e "$RUN_DIR/ui/.vite" ] || { echo "ui/.vite would be served" >&2; exit 1; }

# Pre-build both binaries so tests don't pay compilation cost
echo "Building test binaries..."
export LIF_BINARY="$RUN_DIR/lif"
export LIF_SERVE_BINARY="$RUN_DIR/lif-serve"
export LIF_UI_DIR="$RUN_DIR/ui"
export LIF_E2E_OUT="$RUN_DIR/results"
export LIF_VITE_CACHE="$RUN_DIR/vite-cache"
node "$APP_DIR/scripts/harness.mjs" build "$RUN_DIR"
# The hooks of a developer machine would warn on every item the tests create.
export LIF_NO_HOOKS=1

cd "$APP_DIR"

# Run Playwright tests
pnpm exec playwright test "$@"
