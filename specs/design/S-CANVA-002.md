---
code: S-CANVA-002
title: The agent interviews the user, writes a brief and refines the design with them
type: CANVA
status: implemented
summary: Skills canva-brief and canva-design turn an idea into a confirmed brief, candidates, a chosen design and iterations, with Canva's tools.
risk: normal
refs:
  - afe.yaml
related:
  - S-CANVA-001
  - S-CANVA-003
tests:
  - T-CANVA-UNIT-003
  - T-CANVA-UNIT-004
  - T-CANVA-E2E-002
---

## Intent

Users arrive with a vague idea. The agent asks a few clickable questions, writes a brief the user confirms, then uses Canva's tools and keeps refining until the user is happy.

## Rules

- R1 The brief shall be a JSON document `{ goal, audience, format, size?, mood, colors[], fonts[], text, images[], notes }` checked by a schema; `goal`, `format` and `text` are required and the rendered Markdown brief is saved as a file in the chat folder.
- R2 `canva-brief` shall ask through the question tool in rounds of at most 4 questions with 2 to 5 options and the recommended first, and shall not call a Canva tool before the user confirmed the brief.
- R3 `canva-design` shall create candidates with `generate-design`, present them without choosing for the user, create the chosen one (`create-design-from-candidate`), then iterate (`start-editing-transaction`, `perform-editing-operations`, `commit-editing-transaction`, or a new `generate-design` when the change is large) and export (`export-design`) only on request.
- R4 After each created or changed design the skill shall show a `design-card` block (S-CANVA-003) and record it with `graft_data_put`.
- R5 The skill shall never claim a design was changed when the tool answered an error, and shall keep the editing transaction cancelled (`cancel-editing-transaction`) after a failed batch.

## Invariants

- I1 No design is created, edited, exported, commented or deleted without the user having confirmed the brief or the change.

## Acceptance

- A1 (R1) Given valid and invalid briefs, Then required fields and types are enforced and the Markdown rendering contains each given field. [T-CANVA-UNIT-003]
- A2 (R2, R3, R5, I1) Given a scripted agent run over a fake Canva server, Then no tool is called before confirmation, candidates are not auto-selected, a failed batch ends cancelled and the final answer reports the error. [T-CANVA-UNIT-004]
- A3 (R3, R4) On AFE with the fake agent and the fake server, the user answers the questions, confirms, picks a candidate, asks for a change and sees a card each time. [T-CANVA-E2E-002]

## Decisions

- D1 Skills hold the method; Canva's server holds the tools. Why: nothing is copied from Canva, tool names change on their side only.

## Out of scope

- Publishing, sharing or deleting designs; comments; brand-template management.
