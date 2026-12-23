#!/usr/bin/env bash
# Rebuild the flake and write the hashes nix reports back into flake.nix.
# Usage: scripts/nix-hashes.sh [VERSION]   (VERSION also sets `version = "..."`)
# Uses a local nix if present, else the nixos/nix Docker image (store cached in a volume per image tag).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [ -n "${1:-}" ]; then
    sed -i.bak -E "s/^( *version = )\"[^\"]*\";/\1\"${1#v}\";/" flake.nix && rm flake.nix.bak
fi

# The volume shadows the image's /nix, so it must belong to exactly one image tag:
# a newer image on an old volume runs the old nix without /etc (missing nixbld group).
NIX_IMAGE_TAG=2.35.3

build() {
    local cmd='nix --extra-experimental-features "nix-command flakes" build --no-link -L path:/src#default'
    if command -v nix >/dev/null; then
        nix --extra-experimental-features "nix-command flakes" build --no-link -L "path:$PWD#default"
    else
        docker run --rm -v "$PWD":/src:ro -v "nix-store-lif-$NIX_IMAGE_TAG":/nix "nixos/nix:$NIX_IMAGE_TAG" sh -c "$cmd"
    fi
}

# A warm store reuses a fixed-output result under its old hash, even when go.mod or the
# pnpm lock changed. Reset both hashes to distinct fakes so every run computes them.
sed -i.bak -E \
    -e 's|^( *hash = )"sha256-[^"]*";|\1"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";|' \
    -e 's|^( *vendorHash = )"sha256-[^"]*";|\1"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE=";|' \
    flake.nix && rm flake.nix.bak

# Each failed build reports one fake hash (pnpm deps, then Go modules); the third build passes.
for _ in 1 2 3; do
    if log=$(build 2>&1); then
        echo "flake builds"
        exit 0
    fi
    old=$(sed -n -E 's/^ *specified: *(sha256-[^ ]+)$/\1/p' <<<"$log" | head -1)
    new=$(sed -n -E 's/^ *got: *(sha256-[^ ]+)$/\1/p' <<<"$log" | head -1)
    if [ -z "$old" ] || [ -z "$new" ]; then
        tail -30 <<<"$log" >&2
        exit 1
    fi
    echo "replacing $old -> $new"
    sed -i.bak "s|$old|$new|" flake.nix && rm flake.nix.bak
done
echo "still failing after 3 hash updates" >&2
exit 1
