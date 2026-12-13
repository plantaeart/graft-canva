# List recipes
default:
    @just --list --unsorted

# Repo context for agents: environment, skills, recipes
context:
    bash .agents/skills/afe-get-context/scripts/context.sh

# Check the tools this repo needs (and whether the optional Nix shell is loaded)
setup:
    #!/bin/sh
    if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then ok=$(printf '\033[32m'); bad=$(printf '\033[31m'); off=$(printf '\033[0m'); else ok=; bad=; off=; fi
    for t in git just node npx; do
        if command -v "$t" >/dev/null; then echo "${ok}ok${off}      $t"; else echo "${bad}MISSING${off} $t"; fi
    done
    if [ -n "${IN_NIX_SHELL:-}${DIRENV_DIR:-}" ]; then echo "nix shell: loaded"; else echo "nix shell: not loaded (optional: direnv allow)"; fi

# Add skills from skills.sh, e.g. `just skills-add mattpocock/skills grill-me`
[positional-arguments]
skills-add source +names:
    sh .agents/scripts/skills.sh add "$@"

# Update the third-party skills
skills-update:
    sh .agents/scripts/skills.sh update

# Restore the third-party skills recorded in skills-lock.json
skills-install:
    sh .agents/scripts/skills.sh install

# Unit (node --test) and component (vitest + jsdom) tests: fast, no AFE needed
test: unit cmp

# Unit tests of core/, the skills' scripts and the scripted agent run
unit:
    node --test tests/unit/*.test.ts

# Component tests of the modules (jsdom)
cmp:
    bunx vitest run

# Specs: frontmatter, test codes named in Acceptance, one test title per code
spec-check:
    node scripts/spec-check.ts

# Types of core, tests and the Svelte components
typecheck:
    bunx svelte-check --tsconfig ./tsconfig.json

# afe check on a copy (it refuses the symlinks of node_modules/.direnv)
afe-check:
    #!/bin/sh
    set -e
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    rsync -a --exclude node_modules --exclude .direnv --exclude .git --exclude test-results ./ "$tmp/"
    afe check "$tmp"

# End-to-end on two real AFEs with AFE's fake agent and the fake Canva server. AFE_DIR (default ../../agent-for-everyone) must be built (`bun run build` there)
e2e:
    CI= bunx playwright test

# Everything, in the cheapest-first order: afe check, specs, types, unit, cmp, e2e. Offline
verify: afe-check spec-check typecheck unit cmp e2e
