# frontend-next

The next lif web UI: React 19, Vite, Tailwind 4, TanStack Router, urql, and ten FEK items (table below). The old UI in `../frontend` is untouched. The design idea and its rules are in `../DESIGN.md`.

- `pnpm dev` | `build` | `typecheck` | `lint` | `test` | `codegen`. `lint` fails on a root-absolute `/api` or `/assets` path in `src/` (the path gate), on a colour literal, a Tailwind palette class or a custom property declaration outside `src/styles/` (the colour gate; it also scans `../DESIGN.md`, a root `PRODUCT.md` and `.storybook/*.css`), and on a built-in status, type or priority name as a string literal (the name gate).
- `pnpm codegen` regenerates `src/graphql/generated.ts` from `../internal/graph/schema.graphqls` (the server has introspection off).
- Serve a build: `lif-serve --ui-dir frontend-next/dist`. lif-serve injects `<base href>` per request (`internal/web/embed.go`); `src/lib/paths.ts` derives the router basepath and the API URL from `document.baseURI`. The build uses `base: './'` and writes no Vite manifest (it would land in `dist/`, the served folder).
- `pnpm test:e2e` (`bash e2e/run.sh --project=desk --project=phone`) builds the app and both binaries; each spec starts `lif-serve --ui-dir dist` behind a proxy that mounts it under `/lif` and strips the prefix. `lif.create` in `e2e/fixtures.ts` waits until `item(id)` returns the item.
- `pnpm test:timing` (`bash e2e/run.sh --project=perf --no-deps`) runs the specs tagged `@timing` (time and frame limits) alone, one at a time; `pnpm test:e2e` skips them. Two runs of either in one worktree do not clash: each has its own build folder, binaries, ports and Vite cache.
- `pnpm size` prints the first-load JS (gzip) and fails above 200 KB.

## Storybook and the design docs

- `pnpm storybook` serves Storybook on port 6106. `pnpm build-storybook` builds it; `pnpm test:stories` runs every story in the browser, once per theme, with an axe check.
- Stories sort into three areas: `Foundations` (the token page), `Conventions` (one MDX page per convention, in `src/design/conventions/`), `Pages` (a view on sample data from `src/testing/fake-client.ts`).
- `pnpm test` includes `src/design/design.test.ts`. It checks the story areas, the sections of each convention, the links in `../DESIGN.md` and that no `DESIGN.md` or `PRODUCT.md` stands in this folder. Each failure names the file and the fix.
- `../DESIGN.md` and `../PRODUCT.md` stay in the repository root.

## FEK copies

The items below are copies of the frontend kit (FEK), taken at the FEK commit in the last column.

| FEK item            | Path here                                     | FEK commit |
| ------------------- | --------------------------------------------- | ---------- |
| `theme`             | `src/styles/fek-theme.css` (lif block at end) | `67f6bee`  |
| `surface`           | `src/components/ui/surface.tsx`               | `67f6bee`  |
| `drawer`            | `src/components/ui/drawer.tsx`                | `67f6bee`  |
| `dialog`            | `src/components/dialog/`                      | `67f6bee`  |
| `markdown`          | `src/components/markdown/`                    | `67f6bee`  |
| `media`             | `src/components/media/`                       | `67f6bee`  |
| `data-table`        | `src/components/data-table/`                  | `67f6bee`  |
| `data-view`         | `src/components/data-view/`                   | `67f6bee`  |
| `data-view-toolbar` | `src/components/data-view-toolbar/`           | `67f6bee`  |
| `theme-control`     | `src/components/theme-control/`               | `67f6bee`  |

`src/lib/utils.ts` is the kit's `lib/utils.ts`. The other entries in `src/components/` (the file `connection-indicator.tsx` and the folders `find`, `item-detail`, `items-table`, `shell`) are lif code.

Check drift, from this folder. `FEK` is the kit checkout. A line of output is a file that differs; the kit's stories, tests and docs are not copied, so skip `Only in` lines of the kit.

```sh
FEK=<kit checkout>/registry/fek
for i in dialog markdown media data-table data-view data-view-toolbar theme-control; do
  diff -rqB "$FEK/$i" "src/components/$i" | grep -v "^Only in $FEK/$i:"
done
for i in surface drawer; do diff -B "$FEK/$i/$i.tsx" "src/components/ui/$i.tsx"; done
diff -B "$FEK/lib/utils.ts" src/lib/utils.ts
```

`theme` differs by design: `src/styles/fek-theme.css` keeps the lif block below the kit block, so `diff -B "$FEK/theme/theme.css" src/styles/fek-theme.css` shows only added lines.

Add a FEK item: `cd <FEK>/public/r && mise exec -- npx shadcn@latest add ./<item>.json --cwd <absolute project dir> -o -y` (theme first; local registry dependencies resolve against the directory the command runs in, so run it from `public/r`; do not use `mise exec -C`). `-o` is needed because `src/lib/utils.ts` exists; a non-TTY run stops at that overwrite prompt, exits 0 and writes only some files. Do not run `shadcn init`: it adds a `button.tsx` and a `cn` package that the skeleton does not use.
