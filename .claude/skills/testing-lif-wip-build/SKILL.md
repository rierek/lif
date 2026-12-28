---
name: testing-lif-wip-build
description: "Use when Erik wants to test a merged or unmerged lif change locally: build the line/container worktree and install it as lif-wip, run as the lift alias, without touching the system lif."
---

# Testing a lif build locally (`lift`)

`lift` is a zsh alias for `lif-wip`, the WIP slot next to the released `lif` (Homebrew cask symlink in `/opt/homebrew/bin`). Never overwrite `lif` itself: `just install` is guarded and only runs from the marked main checkout.

## Steps

1. Pick the tree: the line worktree (`worktrees/rel-<x.y>`, branch `release/<x.y>`) for merged work, or the container worktree (`worktrees/<slug>`) for unmerged work. NEVER build in `repo/` when it holds foreign uncommitted changes.
2. In that worktree, once per fresh worktree: `cd frontend && mise exec -- pnpm install --frozen-lockfile` (without it `just install-wip` fails in codegen with "node_modules missing").
3. From the worktree root: `just install-wip`. It builds `lif` and `lif-serve` and installs them as `/opt/homebrew/bin/lif-wip` and `lif-serve-wip`. It overwrites the previous WIP build and is allowed from any tree. It prints the version line (`lif vX (<sha>)` and `tree:`): check that the sha is the tip you meant.
4. Run `lift` (alias, `lift tui`, `lift show <id>`). From the project whose store you want, for example `cd ~/dev/main/SPF_sproutling/repo && lift tui`.
5. Remove with `just uninstall-wip`.

## Alias

Already persisted in `~/.config/zsh/user-aliases.zsh` (symlink into dotfiles). A new alias goes through the wrapper, never by hand: `zsh -ic "alias lift='lif-wip'"`. A different slot name: `LIF_WIP_SUFFIX=<s> just install-wip` gives `lif-<s>`.

## Notes

- The tmux smoke test may use any build path such as `/tmp/lif-smoke`; `lift` is for Erik's own testing.
- The alias only exists in interactive zsh; scripts call `lif-wip` directly.
