---
paths:
  - "frontend-next/**"
---

# Frontend (next)

- Read `DESIGN.md` at the repository root first. It holds the design idea, the rules and where things live. `frontend-next/README.md` holds the commands and the FEK copies.
- Tokens live only in `src/styles/`. A colour literal, a palette class or a custom property declaration elsewhere fails `pnpm lint`. Do not state a token value in a document; link the token.
- Conventions are MDX pages in `src/design/conventions/` (Storybook area `Conventions`). Each has the sections Purpose, Scope, Behaviour, Exceptions, Proof, Components, and the proof is an e2e spec and an embedded story. Link a new page from `DESIGN.md`.
- A new view gets a story in the area `Pages` on sample data (`src/testing/fake-client.ts`). It follows a convention or adds one.
- Story titles start with `Foundations`, `Conventions` or `Pages`. `DESIGN.md` and `PRODUCT.md` stay in the repository root.
- Take a shared part from the FEK copies (list in `frontend-next/README.md`) before an own build.
- Gates, in `frontend-next/`: `pnpm lint`, `pnpm test` (it holds the design conformance test), `pnpm test:stories`. `pnpm verify` runs all gates.
