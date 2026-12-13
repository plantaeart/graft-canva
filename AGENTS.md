# graft-canva

What this repo does: Canva: turns an idea into a Canva design with Canva's own MCP server (you sign in), a brief interview, design cards in the chat and a Designs list.

This folder is a **Graft**: its agent part (skills, tools, `justfile` recipes) is what a chat loads; its UI part is the `afe.yaml` that Agent-For-Everyone (AFE) shows to users.

- Start with `just context`: repo snapshot (environment, skills, recipes).
- Use `just` recipes (`just` lists them) instead of running scripts by hand when a recipe exists.
- When you ask the user to choose between options, use the question tool: one call per round, recommended option first. Never invent data, credentials or file contents the user has to provide.
- Third-party skills (skills.sh) are managed with `just skills-add`, `just skills-update` and `just skills-install`; never edit them by hand.

## UI part

- `afe.yaml`: the Graft settings: `title`, `logo`, `icon`, `version`, `description`, `builtins` (AFE's own modules on/off) and `modules` (this Graft's own modules). Optionally `approval`, `assisted` and prompt `cards` (AFE-level settings of the deployment) and `include`: Grafts this Graft makes available to its users (a chat loads them on demand); people can also add their own on the Grafts page.
- `ui/components/<name>.svelte`: Svelte 5 components of the modules; `ui/locales/<locale>.json`: their texts (`en.json`, `fr.json`).
- `.env.example`: the secrets this Graft needs, without values; the real ones go in `.env` (never committed).
- Build or change modules with the `afe-modules` skill; run `afe check` in this folder after every edit, until it prints PASS.
- Start AFE on this Graft with `afe --default-graft .`, or install it into your AFE with `afe add .` (an add-on keeps only its modules).

## Method (spec-driven)

This Graft is a standalone project. Behavior is specified first in `specs/` (skill `afe-spec`), the user accepts a spec, then tests (skill `afe-testing`), then code; verify with `afe-verify`. A spec is `status: draft` until the user accepts it; never write tests or code for a draft. Test codes in specs are reserved, not yet written.

## Verify

Everything is offline (no Canva account, no network): the Canva server is a fake over stdio (`tests/fixtures/fake-canva-mcp.ts`) and the agent a scripted one.

- `just test`: unit (`node --test`, no dependency) and component tests (vitest + jsdom); the fast loop.
- `just verify`: `afe check`, spec check (`scripts/spec-check.ts`), typecheck (`svelte-check`), unit, component, then e2e.
- `just e2e` needs an AFE checkout that is built (`bun run build` in it): `AFE_DIR` (default `../../agent-for-everyone`). It starts two real AFEs on ports 4390 and 4391 (`CANVA_E2E_PORT` moves them), each with its own data folder.
- Install the dev tools once with `bun install --frozen-lockfile --ignore-scripts`; Playwright needs a Chromium (`bunx playwright install chromium`).
- Test codes (`T-CANVA-…`) lead the test titles and are named by the specs; `just spec-check` fails on a duplicate or a missing one of an `implemented` spec.

## Install

AFE lists the MCP servers of an installed or included Graft, not of the default Graft itself: add this Graft to your AFE (`afe add .`) or include it from your default Graft (`include:` in its `afe.yaml`), then turn Canva on in a chat and sign in.
