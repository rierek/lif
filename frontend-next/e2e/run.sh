#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd "$APP_DIR/.." && pwd)"

# Build the app; lif-serve serves it with --ui-dir (no embed needed)
(cd "$APP_DIR" && pnpm build)
# The served folder holds no Vite manifest (build.manifest is off).
[ ! -e "$APP_DIR/dist/.vite" ] || { echo "dist/.vite would be served" >&2; exit 1; }

# Pre-build both binaries so tests don't pay compilation cost
echo "Building test binaries..."
export LIF_BINARY="$PROJECT_ROOT/lif"
export LIF_SERVE_BINARY="$PROJECT_ROOT/lif-serve"
export LIF_UI_DIR="$APP_DIR/dist"
mise exec -- go build -o "$LIF_BINARY" "$PROJECT_ROOT/cmd/lif"
mise exec -- go build -o "$LIF_SERVE_BINARY" "$PROJECT_ROOT/cmd/lif-serve"

cd "$APP_DIR"

# Run Playwright tests
pnpm exec playwright test "$@"
