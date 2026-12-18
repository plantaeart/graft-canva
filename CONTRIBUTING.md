# Contributing

1. Branch from `main`; one change per PR.
2. Behavior is specified first in `specs/` (skill `afe-spec`), then tested, then coded. A change that alters behavior changes its spec in the same PR.
3. Before pushing, run `just verify`: `afe check`, spec check, typecheck, unit, component and end-to-end tests. All of it is offline (a fake Canva server, a scripted agent). Install the tools with `bun install --frozen-lockfile --ignore-scripts`. Typecheck, component and e2e tests need an Agent-For-Everyone (AFE) checkout (`just e2e` reads `AFE_DIR`), so CI runs only the spec check and the unit tests.
4. Commit message: one line, `type: summary` (`feat`, `fix`, `refactor`, `chore`, `docs`).
5. Fill the PR template (WHAT / HOW). `main` takes squash or rebase merges once the checks are green.

Never commit a token, a key or a `.env`: this Graft holds no secret, Canva's own server does the sign-in.
