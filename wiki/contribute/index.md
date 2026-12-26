---
title: "Contribute"
description: "Report bugs and requests, build Lif from source, license and credit."
---

## Report bugs and requests

Read [Known limitations](../known-limitations/) first. Your problem may already be listed there, with a workaround.

Report bugs in the issue tracker with the bug form: <https://github.com/rierek/lif/issues/new?template=bug_report.yml>. Reports about Lif go there, not to `hmans/beans`. The form asks for your Lif version (`lif version`), the command and flags, the observed and expected behavior, and steps to reproduce.

Propose features in GitHub Discussions, category [Ideas & Proposals](https://github.com/rierek/lif/discussions/categories/ideas-proposals), one discussion per proposal. Ask questions in [Q&A](https://github.com/rierek/lif/discussions/categories/q-a).

Focused pull requests are welcome. Open an issue first; a new feature needs an agreed Discussion. Feature pull requests without a Discussion are declined. There is no promise about review or response times. See [`CONTRIBUTING.md`](https://github.com/rierek/lif/blob/main/CONTRIBUTING.md) for the full flow.

## Build from source

You need Git and [mise](https://mise.jdx.dev). `mise` installs the toolchain declared in `mise.toml`: Go, Node.js and pnpm. The Go module requires Go 1.26 (`go.mod`). The docs site builds with `npm ci` and `npm run build`, not with pnpm. Install [`just`](https://just.systems) separately: `mise.toml` does not list it.

```sh
git clone https://github.com/rierek/lif.git
cd lif
mise install
mise run setup
```

Then use `just`:

| Command | What it does |
|---|---|
| `just build` | Builds the stamped binaries `lif` and `lif-serve`. It runs `mise run build`. |
| `just test` | Runs the Go tests (`go test -count=1 ./...`). |
| `just test-race` | Runs the Go tests with the race detector. |
| `just test-web` | Runs the unit tests of the web UI. |
| `just check-web` | Runs the type check and the lint of the web UI. |
| `just test-e2e` | Runs the browser tests of the web UI. Once before: `pnpm exec playwright install chromium` in `frontend-next/`. |
| `just verify-web` | Runs every check of the web UI, as CI does. |
| `just docs-gen` | Generates the command reference pages. |
| `just docs-build` | Generates the command pages and builds the docs site. |
| `just docs-dev` | Serves the docs site with live reload. |

On Windows, `test-race`, `docs-build`, `docs-dev`, `doc-media`, `nix-hashes` and `release` are not available.

### A checkout from before 0.24

Until 0.23 `frontend/` held another web UI, built with SvelteKit. Its output stays in your checkout after a pull, and Git shows it as untracked files. Remove it once, then install the new packages:

```sh
git clean -fdx frontend/.svelte-kit frontend/build frontend/node_modules
mise run setup
```

TUI screenshots and GIFs are generated, not committed: `just doc-media` needs vhs (v2 or later) and ffmpeg; `just docs-build` runs it, and the docs workflow runs it on every deploy.

### Nix development shell

`nix develop` opens a shell with Go, `gopls`, `gotools`, `go-tools`, Node.js, pnpm 10, `just` and `mise`.

### Maintain the Nix flake

`flake.nix` pins hashes of the Go module set (`vendorHash`) and the pnpm dependency set (`pnpmDeps`). A change to `go.mod`, `go.sum` or `frontend-next/pnpm-lock.yaml` without a hash update breaks `nix profile install`.

Run `just nix-hashes` after such a change, or `just nix-hashes 0.16.0` to also set `version` for an upcoming release. It builds the flake, writes each `got:` hash from a mismatch into `flake.nix` and repeats until the build passes. It first replaces both hashes with placeholders, so a cached build cannot hide a stale hash. It uses a local `nix` if present, otherwise a pinned version of the `nixos/nix` Docker image. Commit `flake.nix` with the lockfile change.

Three guards catch a forgotten update:

- The `nix` workflow builds the flake on pull requests and on pushes to `main`, `milestone/**` and `release/**` that touch the flake, `go.mod`/`go.sum` or the lockfile of the web UI.
- The `release` workflow runs the same build, and checks that `version` matches the tag, before goreleaser publishes anything. It also waits for the Go checks (`test`) and the web UI checks (`web`).
- `just release` refuses to tag when `version` in `flake.nix` differs from the next version.

To refresh the nixpkgs pin, run `nix flake update`, then `just nix-hashes`, and commit `flake.nix` and `flake.lock` together.

## License

Lif is distributed under the Apache License 2.0. See the [`LICENSE`](https://github.com/rierek/lif/blob/main/LICENSE) file in the repository.

## Credit

Lif started as a fork of [`hmans/beans`](https://github.com/hmans/beans) by Hendrik Mans. The original idea and the first implementation come from that project. See [About](../about/) for the origin and the attribution.
