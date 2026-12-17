#!/usr/bin/env bash
set -euo pipefail

# e2e/global-setup.ts builds the frontend and test binaries
cd "$(dirname "$0")/.."
mise exec -- pnpm exec playwright test "$@"
