# frontend-next

The next lif web UI: React 19, Vite, Tailwind 4, TanStack Router, urql, and the FEK items `theme`, `surface`, `drawer` and `markdown` (with its dependencies `media` and `dialog`, in `src/components/markdown`, `media` and `dialog`). The old UI in `../frontend` is untouched.

- `pnpm dev` | `build` | `typecheck` | `lint` | `test` | `codegen`. `lint` fails on a root-absolute `/api` or `/assets` path in `src/`.
- `pnpm codegen` regenerates `src/graphql/generated.ts` from `../internal/graph/schema.graphqls` (the server has introspection off).
- Serve a build: `lif-serve --ui-dir frontend-next/dist`. lif-serve injects `<base href>` per request (`internal/web/embed.go`); `src/lib/paths.ts` derives the router basepath and the API URL from `document.baseURI`. The build uses `base: './'` and writes no Vite manifest (it would land in `dist/`, the served folder).
- `pnpm test:e2e` (`bash e2e/run.sh --project=desk --project=phone`) builds the app and both binaries; each spec starts `lif-serve --ui-dir dist` behind a proxy that mounts it under `/lif` and strips the prefix. `lif.create` in `e2e/fixtures.ts` waits until `item(id)` returns the item.
- `pnpm test:timing` (`bash e2e/run.sh --project=perf --no-deps`) runs the specs tagged `@timing` (time and frame limits) alone, one at a time; `pnpm test:e2e` skips them. Two runs of either in one worktree do not clash: each has its own build folder, binaries, ports and Vite cache.
- `pnpm size` prints the first-load JS (gzip) and fails above 200 KB.

Add a FEK item: `cd <FEK>/public/r && mise exec -- npx shadcn@latest add ./<item>.json --cwd <absolute project dir> -o -y` (theme first; local registry dependencies resolve against the directory the command runs in, so run it from `public/r`; do not use `mise exec -C`). `-o` is needed because `src/lib/utils.ts` exists; a non-TTY run stops at that overwrite prompt, exits 0 and writes only some files. Do not run `shadcn init`: it adds a `button.tsx` and a `cn` package that the skeleton does not use.
