---
code: S-CANVA-003
title: Designs appear as cards in the chat and are kept in a Designs list
type: CANVA
status: implemented
summary: The design-card block validates and shows a design; the Designs sidebar module lists, opens, refines and removes the saved ones.
risk: normal
refs:
  - afe.yaml
  - ui/locales/en.json
related:
  - S-CANVA-001
  - S-CANVA-002
tests:
  - T-CANVA-UNIT-005
  - T-CANVA-UNIT-006
  - T-CANVA-CMP-001
  - T-CANVA-CMP-002
  - T-CANVA-E2E-003
---

## Intent

The user sees each design where it was made and finds it again later.

## Rules

- R1 A `design-card` block shall be JSON `{ id, title, url, thumbnailUrl?, format?, status?, brief? }` where `url` and `thumbnailUrl` are `https` addresses on a Canva host list (`canva.com` and its subdomains); anything else is refused with the reason and the JSON kept collapsed.
- R2 The card shall show title, thumbnail when present, format and status, **Open in Canva** (a link that opens a new tab with `noopener`), and a row labelled **Quick changes** with the buttons "Change text", "Change colours", "Resize" that send a message through `afe.send`: the message names the design by its title and the design id goes in the hidden note (`afe.send(text, { note })`), so the user never sees the id; once one of them is pressed, the buttons lock (a message the user types later does not lock them: a Graft block is not told of later messages).
- R3 A design record `{ id, title, url, thumbnailUrl?, format?, status, brief?, createdAt, updatedAt }` shall be kept in `afe.data` collection `designs` by `id`; the agent writes it with `graft_data_put` and the module through the same validation.
- R4 The Designs sidebar module shall list records newest first with search by title and filter by status, open one in Canva, **Refine this** (sends a message with the title; the id goes in the hidden note), and delete after a confirmation that deletes only the record, not the Canva design.
- R5 With no record, the module shall show the empty state and the setup notice of S-CANVA-001 R3.

## Invariants

- I1 A card or list never loads an address outside the host list of R1, and never shows a token.

## Acceptance

- A1 (R1, I1) Given a valid block and blocks with an `http` URL, a `javascript:` URL, a host `evil.example` and a thumbnail on another host, Then the first renders and each other is refused with its reason. [T-CANVA-UNIT-005]
- A2 (R3) Given the record schema, Then required fields are enforced, `updatedAt` follows each write and an unknown field is refused. [T-CANVA-UNIT-006]
- A3 (R1, R2) Given a valid block, Then the card shows its fields, Open in Canva has `rel` with `noopener`, the Quick changes label is shown, a button sends its text with no id and the id in the note, and the buttons lock once one is pressed. [T-CANVA-CMP-001]
- A4 (R4, R5) Given three records, Then they list newest first, search and status filter work, delete asks first and removes the record only; with none, the empty state shows. [T-CANVA-CMP-002]
- A5 (R3, R4) On AFE, a design recorded by the agent shows in the Designs list and survives a reload. [T-CANVA-E2E-003]

## Decisions

- D1 Records live in `afe.data`, not files. Why: nothing leaves the user's database and the agent has the same rows.

## Out of scope

- Mirroring the user's whole Canva library; thumbnails stored locally.
