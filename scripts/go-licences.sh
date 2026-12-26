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

# Read and checked by a person, one "module@version licence" per line, as go-licenses reports them:
#   golang-lru: MPL-2.0 asks to say where the source is, which `save` does in SOURCE.txt. gqlgen pulls it in, unchanged.
#   go-localereader: ships no licence file; its README says MIT. The text in scripts/licence-texts is the LICENSE that
#     upstream added after v0.0.1, verbatim (github.com/mattn/go-localereader, commit 6bae6c9).
EXCEPTIONS='github.com/hashicorp/golang-lru/v2@v2.0.7 MPL-2.0
github.com/mattn/go-localereader@v0.0.1 Unknown'

# go-licenses classifies one licence file per directory, so a module with several needs a person to read each:
# "module file...". Any other file fails. NOTICE, PATENTS and THIRD-PARTY-NOTICES are not licence files.
#   roaring, vellum: Apache-2.0 (roaring's LICENSE adds BSD-3-Clause parts from Go).
#   go-udiff: LICENSE-BSD (BSD-3-Clause, the code taken from Go) and LICENSE-MIT; both apply.
#   golang-lru: simplelru/LICENSE_list is the BSD-3-Clause of Go's list.go.
#   yaml.v2: LICENSE.libyaml is MIT.
REVIEWED_FILES='github.com/RoaringBitmap/roaring/v2 LICENSE LICENSE-2.0.txt
github.com/blevesearch/vellum LICENSE levenshtein/LICENSE
github.com/aymanbagabas/go-udiff LICENSE-BSD LICENSE-MIT
github.com/hashicorp/golang-lru/v2 LICENSE simplelru/LICENSE_list
gopkg.in/yaml.v2 LICENSE LICENSE.libyaml'

# modules.txt and SOURCE.txt name the module that go.mod requires, not a replacement.
! grep -q '^replace' go.mod || { echo "go-licences: go.mod has a replace line, which this script does not handle" >&2; exit 1; }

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
                    if (!(r[3] in ok) && !((r[1] "@" version[m], r[3]) in excepted))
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
    save "$tmp/texts" # fails on a missing licence text or an unreviewed second licence file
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
        : >"$tmp/found"
        while IFS=$'\t' read -r mod version root sub; do
            for from in "$root$sub" "scripts/licence-texts/$mod@$version$sub"; do
                for file in "$from"/*; do
                    [[ -f $file && ${file##*/} =~ ^(licen[cs]e|copying|copyright|notice|patents|unlicense|third[-_]party)([-._].*)?$ && $file != *.go ]] || continue
                    to=$dir/$mod$sub
                    mkdir -p "$to"
                    install -m 644 "$file" "$to/"
                    file=$sub/${file##*/}
                    printf '%s\t%s\n' "$mod" "${file#/}" >>"$tmp/found"
                done
            done
        done <"$tmp/dirs"
        {
            echo "Third-party software in lif and lif-serve (${t}); the licence texts are in the folders beside this file."
            echo
            go env GOVERSION | sed 's/^go/go /'
            cut -f1,2 "$tmp/dirs" | sort -u | tr '\t' ' '
        } >"$dir/modules.txt"
        printf '%s\n' "$REVIEWED_FILES" >"$tmp/reviewed"
        if ! sort -u "$tmp/found" | awk -F '\t' '
            FILENAME == ARGV[1] { n = split($0, f, " "); for (i = 2; i <= n; i++) reviewed[f[1], f[i]] = 1; next }
            FILENAME == ARGV[2] { version[$1] = $2; next }
            {
                name = tolower($2)
                sub(/.*\//, "", name)
                if (name !~ /^(licen[cs]e|copying|copyright|unlicense)/) next
                if (name !~ /^copyright/) text[$1] = 1 # a NOTICE or COPYRIGHT alone is no licence text
                count[$1]++
                files[$1] = files[$1] " " $2
                if (!(($1, $2) in reviewed)) unread[$1] = 1
            }
            END {
                for (m in version) if (!(m in text)) {
                    print "go-licences: " m "@" version[m] " has no licence text: add a reviewed one to scripts/licence-texts/" m "@" version[m] "/"
                    bad = 1
                }
                for (m in unread) if (count[m] > 1) {
                    print "go-licences: " m "@" version[m] " has several licence files (" substr(files[m], 2) "): read each, then name them in REVIEWED_FILES in scripts/go-licences.sh"
                    bad = 1
                }
                exit bad
            }
        ' "$tmp/reviewed" "$tmp/dirs" - >&2; then
            exit 1
        fi
        while read -r mod version; do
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
