---
code: S-CANVA-002
title: The agent writes a brief, composes the design with code and refines it
type: CANVA
status: implemented
summary: Skills canva-brief and canva-design turn an idea into a confirmed brief, a design composed with code, and iterations.
risk: normal
refs:
  - afe.yaml
  - assets/blank.pdf
  - core/compose.ts
  - .agents/skills/canva-design/scripts/compose.ts
  - .agents/skills/canva-design/references/look.md
related:
  - S-CANVA-001
  - S-CANVA-003
tests:
  - T-CANVA-UNIT-003
  - T-CANVA-UNIT-004
  - T-CANVA-UNIT-007
  - T-CANVA-UNIT-008
  - T-CANVA-UNIT-009
  - T-CANVA-UNIT-010
  - T-CANVA-E2E-002
---

## Intent

Users arrive with a vague idea. The agent asks a few clickable questions, writes a brief the user confirms, then designs it itself: it writes the design as code and puts it in Canva as separate, editable layers. The result looks made by a designer, not generated.

## Rules

- R1 The brief shall be a JSON document `{ goal, audience, format, size?, mood, colors[], fonts[], text, images[], notes }` checked by a schema; `goal`, `format` and `text` are required and the rendered Markdown brief is saved as a file in the chat folder.
- R2 `canva-brief` shall ask through the question tool in rounds of at most 4 questions with 2 to 5 options and the recommended first, and shall not call a Canva tool before the user confirmed the brief.
- R3 `canva-design` shall compose the design: a design file run by `compose.ts`, an empty page of the design's size made from `assets/blank.pdf` (`import_design_from_url`, `add_page`, `merge_designs`), then its layers with `edit_design`. It shall use Canva's generation (`create_design`) only when the user asks for it.
- R4 After each created or changed design the skill shall show a `design-card` block (S-CANVA-003) and record it with `graft_data_put`.
- R5 The skill shall never claim a design was changed when the tool answered an error, and shall cancel the draft (`edit_design` with `finalize: "cancel"`) after a failed operation.
- R6 The skill shall show the draft and save it (`finalize: "commit"`) only once the user approved it, and export (`export_design`) only on request.
- R7 A design file shall describe a page (title, size, background) and layers from the bottom up: a `drawing` (SVG markup), a `rect`, an `element` (a Canva id) or a `live` text. `compose.ts build` shall refuse, with the layer and the reason, what Canva would refuse or show wrong: sizes and colours outside Canva's limits, two layers of one name, a layer outside the page, markup with `<text>`, `<image>`, `<filter>`, `<foreignObject>`, `<script>` or a number that is not one, and an element id used in two drawings.
- R8 `compose.ts` shall write a preview and one file per drawing, send a drawing only to an `https` address of canva.com, send it again only when its content changed, and print the operations of `edit_design` in layer order.
- R9 Lettering shall be drawn from a Google Fonts file with its kerning, kept in the design's folder after the first use; a letter the font does not have is an error that names it.
- R10 The skills shall name only tools Canva's server lists (`tests/support/canva-tools.ts`).

## Invariants

- I1 No design is created, edited, exported, commented or deleted without the user having confirmed the brief or the change.

## Acceptance

- A1 (R1) Given valid and invalid briefs, Then required fields and types are enforced and the Markdown rendering contains each given field. [T-CANVA-UNIT-003]
- A2 (R2, R3, R5, R6, I1) Given a scripted agent run over a fake Canva server, Then no tool is called before confirmation, nothing is generated unless asked, only an approved draft is saved, a failed one ends cancelled and the final answer reports the error. [T-CANVA-UNIT-004]
- A3 (R3, R4, R6) On AFE with the fake agent and the fake server, the user answers the questions, confirms, sees no card until they save the draft, asks for a change and sees a card each time. [T-CANVA-E2E-002]
- A4 (R3, R10) Given the two skills, Then every Canva tool they name is one Canva's server lists, and they hold the blank page's address and the setup, sign-in and plan messages. [T-CANVA-UNIT-007]
- A5 (R7) Given design files with each fault of R7, Then each is refused with the layer and the reason, and a sound one is accepted. [T-CANVA-UNIT-008]
- A6 (R8) Given a design file, Then its drawings are sent once, sent again only after a change, never to another host, and the operations follow the layers. [T-CANVA-UNIT-009]
- A7 (R9) Given a font, Then a word fits the asked width, keeps its anchor, the font is downloaded once, and a missing letter or family is named. [T-CANVA-UNIT-010]

## Decisions

- D1 Skills hold the method; Canva's server holds the tools. Canva renamed its tools in 2026, so a test compares the skills with the last known list.
- D2 Drawings are uploaded as SVG files rather than sent as `insert_shape` paths. Why: the assistant would have to retype every curve in a tool call; a file is exact, and Canva keeps it as vectors that can be recoloured.
- D3 Lettering is drawn. Why: Canva's server cannot choose a typeface, and text it adds has the default font. Cost: the user asks the assistant to change those words.
- D4 The empty page comes from a public file of this repo. Why: Canva's server cannot make a blank design, and copying one of the user's designs would carry its content.
- D5 `opentype.js` (MIT) is vendored in the skill. Why: skills run with no install step, and it brings kerning and every font format.
- D6 Canva's library is not searched. Why: its server has no such tool and its public pages refuse automated readers; the user can paste a link.

## Out of scope

- Publishing, sharing or deleting designs; comments; brand-template management; animation.
