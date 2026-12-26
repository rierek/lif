# Contributing to Lif

## Where to go

- **Question:** ask in [Q&A](https://github.com/rierek/lif/discussions/categories/q-a). Check the [Known Limitations](https://rierek.github.io/lif/known-limitations/) page and the CLI reference first.
- **Idea or feature request:** open one discussion per proposal in [Ideas & Proposals](https://github.com/rierek/lif/discussions/categories/ideas-proposals). If we agree on it, I turn it into an issue.
- **Bug:** open an [issue](https://github.com/rierek/lif/issues/new?template=bug_report.yml) with the bug form. I need `lif version`, the command and flags, what you saw, what you expected, and steps to reproduce.
- **Code or docs change:** open a pull request, after an issue exists (Dependabot is exempt). For anything larger than a small fix, agree on the direction in the issue first.

## How I answer issues

An open issue without a status label is new. I use these labels:

- `status: in progress`: I am looking into it or working on the fix.
- `status: waiting for input`: I need something from you.
- `status: planned`: the fix is accepted and has an owner (you or me), but work has not started.

I close an issue with a closing comment when it is done. For a fix, the comment names the release that carries it. A reproduced bug without a planned fix stays open. I say so in a comment.

## Fixing a bug yourself

The bug form asks whether you want to fix it. If you do, I add the label `contributor fix proposed`. We agree on the expected behavior and scope in the issue. Then I invite you to open a pull request that links the issue.

## Branches

`main` only carries released states. Work lands on the open release line first and reaches `main` with the next release.

- Target your pull request at the current `release/0.N` branch (the highest one), not at `main`.
- Branch from that line, or from `main` if you already have; the maintainer can retarget the pull request.
- Pull requests against `main` are retargeted before merging.

## Before you open a pull request

- One concern per pull request.
- `just test` passes; `just test-web` and `just test-e2e` too if you touched `frontend/`, `just verify-web-next` if you touched `frontend-next/`.
- Behavior changes come with a test that fails without them.
- User-visible changes update `README.md` or the matching page under `wiki/`.
- Commit titles follow Conventional Commits: `<type>(<scope>): <subject>`, for example `fix(cli): reject empty titles`.

Describe the change as Why (why it is needed), How (the approach), and What (what changes). The pull request template has the headings. Keep commits meaningful. After the merge I comment in the issue with what landed in the release line.

CI runs on every pull request. For first-time contributors GitHub holds it until the maintainer approves the run.

## Windows

Windows needs Git, `just` and the tools `mise.toml` pins, but no Git Bash or WSL. `just lint`, `just test`, `just test-web`, `just check-web` and `just test-e2e` work there, and CI runs them on `windows-latest`, next to the codegen, typecheck, lint and unit checks of `frontend-next/` and the e2e specs of it that touch the system. `just verify-web-next` works there too. The recipes that drive bash, tmux or `install` stay Unix-only, and `just --list` on Windows leaves them out. The mise tasks `release:*`, `dev:kill` and `test:zsh` stay Unix-only too.

## License

Lif is licensed under Apache-2.0. By submitting a contribution you agree that it is licensed under the same terms.
