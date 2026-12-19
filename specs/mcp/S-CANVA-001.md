---
code: S-CANVA-001
title: The Graft brings Canva's remote MCP server, set up by signing in
type: CANVA
status: implemented
summary: .mcp.json declares Canva's official remote server; AFE lists it off until sign-in; the Graft holds no secret.
risk: high
refs:
  - afe.yaml
related:
  - S-CANVA-002
  - S-CANVA-003
tests:
  - T-CANVA-UNIT-001
  - T-CANVA-UNIT-002
  - T-CANVA-E2E-001
---

## Intent

Designs are made by Canva's own MCP server, which the user signs in to. The Graft only declares it and guides the user; it never stores a token.

## Rules

- R1 `.mcp.json` shall declare one server `canva`, type `http`, URL `https://mcp.canva.com/mcp`, no `env`, no `headers` and no key; the `mcp:` block of `afe.yaml` shall give it a label and a description and no key slot (AFE's Sign in button does the login).
- R2 `afe check` shall pass on the Graft, and a test shall fail if `.mcp.json` holds a second server, a header, an env or a secret-shaped value.
- R3 While the server is off or not signed in, the Designs module shall show "Turn on the Canva server and sign in" with the steps (MCP module, Canva under this Graft, Sign in, turn on, reload the chat) and a button that sends no tool call; once designs tools are present in the chat the notice is hidden.
- R4 The skills shall not call a Canva tool before the server is in the chat (signed in, Graft loaded), and shall try one Canva tool before saying it is missing; when a tool call fails with an authorisation error the skill shall say to Sign in again and not retry in a loop.
- R6 `afe.yaml` shall list `requires: [canva]`, so the Graft cannot be loaded in a chat until the Canva server is ready.
- R5 Plan limits shall be told to the user when a tool fails for them (some tools need Canva Pro: autofill, brand templates, resize), never worked around.

## Invariants

- I1 No file of this repo holds a Canva token, client secret or password.

## Acceptance

- A1 (R1, R2, R6, I1) Given the repo files, Then `afe.yaml` requires `canva`, `.mcp.json` is exactly the declaration of R1, a planted header/env/second server fails the test, and a scan finds no secret. [T-CANVA-UNIT-001]
- A2 (R3, R4, R5) Given tool lists with and without Canva tools, and errors of kind authorisation and plan, Then the notice, the sign-in message and the plan message appear as stated. [T-CANVA-UNIT-002]
- A3 (R1, R3, R6) On AFE, the Graft's server shows read-only in the MCP module under the Graft with Sign in, no process or login starts by itself, and a chat that loads the Graft before sign-in is refused with the reason. [T-CANVA-E2E-001]

## Decisions

- D1 Source of the endpoint and tool names: Canva's developer documentation (canva.dev/docs/apps/mcp and its tools page, tool names such as `generate-design`, `create-design-from-candidate`, `export-design`); the endpoint URL appears in third-party setup guides, to be confirmed against Canva's Help Center page before release (open item).
- D2 The server is Canva's own, not a proxy. Why: it keeps the login and permissions with Canva.

## Out of scope

- A proxy or cache of Canva's tools; Canva's developer MCP (for app builders).
