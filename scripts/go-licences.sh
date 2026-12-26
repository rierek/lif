#!/usr/bin/env bash
# Licences of the Go modules that are built into lif and lif-serve.
#   go-licences.sh check      fails and names each module with a licence outside the allowed list (needs network once, for go-licenses)
#   go-licences.sh save DIR   writes their licence and notice files to DIR/<os>_<arch>/ (offline)
# The allowed list is ALLOWED in frontend-next/scripts/licences.ts: one policy for the web UI packages and the Go modules.
# TARGETS holds "os/arch" pairs; the default is what .goreleaser.yaml builds.
# GO_LICENCE_DIR holds the LICENSE and PATENTS of Go itself; the default is GOROOT, which lacks them in nixpkgs.
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C CGO_ENABLED=0

TARGETS=${TARGETS:-linux/386 linux/amd64 linux/arm64 windows/386 windows/amd64 windows/arm64 darwin/amd64 darwin/arm64}
GO_LICENSES=github.com/google/go-licenses/v2@v2.0.1

# Read and checked by a person, one "module licence" per line, as go-licenses reports them:
#   golang-lru: MPL-2.0 asks to say where the source is, which `save` does in SOURCE.txt. gqlgen pulls it in, unchanged.
#   go-localereader: ships no licence file; its README says MIT (text in scripts/licence-texts).
EXCEPTIONS='github.com/hashicorp/golang-lru/v2 MPL-2.0
github.com/mattn/go-localereader Unknown'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# "module version import-path directory", tab-separated, per third-party package of the target $1.
packages() {
    GOOS=${1%/*} GOARCH=${1#*/} go list -deps \
        -f '{{$p := .}}{{with .Module}}{{if not .Main}}{{.Path}}{{"\t"}}{{.Version}}{{"\t"}}{{$p.ImportPath}}{{"\t"}}{{$p.Dir}}{{end}}{{end}}' \
        ./cmd/lif ./cmd/lif-serve
}

check() {
    local allowed t
    allowed=$(sed -n 's/^const ALLOWED = \[\(.*\)\];$/\1/p' frontend-next/scripts/licences.ts | tr -d "' ")
    if [ -z "$allowed" ]; then
        echo "go-licences: no ALLOWED list found in frontend-next/scripts/licences.ts" >&2
        exit 1
    fi
    GOBIN=$tmp go install "$GO_LICENSES"
    printf '%s\n' "$EXCEPTIONS" >"$tmp/exceptions"
    : >"$tmp/problems"
    for t in $TARGETS; do
        packages "$t" >"$tmp/packages"
        if ! GOOS=${t%/*} GOARCH=${t#*/} "$tmp/go-licenses" report ./cmd/lif ./cmd/lif-serve >"$tmp/report" 2>"$tmp/log"; then
            cat "$tmp/log" >&2
            exit 1
        fi
        awk -v allowed="$allowed" '
            BEGIN { n = split(allowed, a, ","); for (i = 1; i <= n; i++) ok[a[i]] = 1 }
            FILENAME == ARGV[1] { split($0, e, " "); excepted[e[1], e[2]] = 1; next }
            FILENAME == ARGV[2] { split($0, p, "\t"); version[p[1]] = p[2]; next }
            {
                split($0, r, ",")
                for (m in version) if (r[1] == m || index(r[1], m "/") == 1) {
                    seen[m] = 1
                    if (!(r[3] in ok) && !((r[1], r[3]) in excepted))
                        print r[1] "@" version[m] " has the licence " r[3] ", which is not allowed"
                }
            }
            END { for (m in version) if (!(m in seen)) print m "@" version[m] " got no licence from go-licenses" }
        ' "$tmp/exceptions" "$tmp/packages" "$tmp/report" >>"$tmp/problems"
    done
    if [ -s "$tmp/problems" ]; then
        sort -u "$tmp/problems" | sed 's/^/go-licences: /' >&2
        echo "go-licences: allowed is ALLOWED in frontend-next/scripts/licences.ts; exceptions are in scripts/go-licences.sh" >&2
        exit 1
    fi
    echo "go-licences: all Go module licences are allowed"
}

save() {
    local out=$1 t dir goroot mod version root sub from to file
    goroot=${GO_LICENCE_DIR:-$(go env GOROOT)}
    rm -rf "$out"
    shopt -s nullglob nocasematch
    for t in $TARGETS; do
        dir=$out/${t%/*}_${t#*/}
        mkdir -p "$dir/go"
        # The standard library and runtime are in every binary too.
        install -m 644 "$goroot/LICENSE" "$goroot/PATENTS" "$dir/go/"
        # Each directory from a used package up to its module root, once: "module version root subdirectory".
        packages "$t" | awk -F '\t' -v OFS='\t' '{
            sub_ = substr($3, length($1) + 1)
            root = substr($4, 1, length($4) - length(sub_))
            while (!seen[$1, sub_]++) {
                print $1, $2, root, sub_
                if (!sub("/[^/]*$", "", sub_)) break
            }
        }' >"$tmp/dirs"
        while IFS=$'\t' read -r mod version root sub; do
            for from in "$root$sub" "scripts/licence-texts/$mod@$version$sub"; do
                for file in "$from"/*; do
                    [[ -f $file && ${file##*/} =~ ^(licen[cs]e|copying|copyright|notice|patents|unlicense|third[-_]party)([-._].*)?$ && $file != *.go ]] || continue
                    to=$dir/$mod$sub
                    mkdir -p "$to"
                    install -m 644 "$file" "$to/"
                done
            done
        done <"$tmp/dirs"
        {
            echo "Third-party software in lif and lif-serve (${t}); the licence texts are in the folders beside this file."
            echo
            go env GOVERSION | sed 's/^go/go /'
            cut -f1,2 "$tmp/dirs" | sort -u | tr '\t' ' '
        } >"$dir/modules.txt"
        while read -r mod version; do
            # A NOTICE alone is no licence text.
            if [ -z "$(find "$dir/$mod" \( -iname 'licen?e*' -o -iname 'copying*' -o -iname 'unlicense*' \) 2>/dev/null)" ]; then
                echo "go-licences: $mod@$version has no licence text: add a reviewed one to scripts/licence-texts/$mod@$version/" >&2
                exit 1
            fi
            if grep -rq "Mozilla Public License" "$dir/$mod"; then
                echo "$mod $version is under the Mozilla Public License 2.0. Its source code:" \
                    "https://proxy.golang.org/$(printf '%s/@v/%s' "$mod" "$version" | sed 's/[A-Z]/!&/g' | tr 'A-Z' 'a-z').zip" >>"$dir/SOURCE.txt"
            fi
        done < <(cut -f1,2 "$tmp/dirs" | sort -u)
    done
}

case "${1:-}" in
    check) check ;;
    save) save "${2:?usage: go-licences.sh save DIR}" ;;
    *)
        echo "usage: go-licences.sh check | save DIR" >&2
        exit 2
        ;;
esac
