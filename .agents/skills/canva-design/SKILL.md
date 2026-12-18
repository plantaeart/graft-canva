---
name: canva-design
description: Use after canva-brief, or when the user asks to change a design already made with Canva. Creates candidates with Canva's server, lets the user choose, creates the chosen design, iterates on their requests, shows a design card each time and records it. Never changes or exports a design without the user's confirmation.
---

# Canva design

The method here; the tools are Canva's own (their names and answers come from Canva's server, nothing is copied). Canva's tools exist in the chat only after the user signed in and the chat loaded this Graft (the server comes with it): if `generate-design` is not listed, call one Canva tool before saying so; if none answers, say exactly "Sign in to Canva: MCP module, Canva under this Graft, Sign in, then reload the chat." and stop.

**Never create, edit, export, comment or delete a design before the user confirmed the brief (`canva-brief`) or, later, the change you describe in one sentence.**

## Create

1. Call `generate-design` with the confirmed brief as the query. It answers a job with candidates (`candidate_id`, `url`, `thumbnails`).
2. Show the candidates (their links) and ask which one with the question tool. **Never choose for the user.** None chosen: ask what to change in the brief, and only call `generate-design` again after they confirm.
3. Call `create-design-from-candidate` with the job's `id` and the chosen `candidate_id`. Give the user the edit link.
4. Show the card and record it (below).

## Iterate

Ask what to change. Say the change in one sentence and get a yes (question tool) **before** any tool call. Then:

- A small change (text, colours, fonts of existing elements): `start-editing-transaction`, then `perform-editing-operations` with the `transaction_id` and the `element_id`s it listed, then `commit-editing-transaction`. Check every operation result says `success`.
- A large change (new layout, new idea): a new `generate-design`, back to **Create**, step 2.
- A failed batch (a tool error, or an operation that is not `success`, or a commit that fails): call `cancel-editing-transaction`, never commit, tell the user the error as the tool gave it and that nothing was changed. **Never say a design was changed when the tool answered an error.** Do not retry the same transaction.
- Export only when the user asks: `export-design` with the design id and a format. The links expire: give them at once, do not store them.

## Errors

- Authorisation (not signed in, expired): say "Canva did not accept the request: you are not signed in, or the sign-in expired. Sign in again: open the MCP module, find Canva under this Graft, press Sign in, then reload the chat. I will not retry until then." and stop; no retry loop.
- Plan limit (some tools need Canva Pro: autofill, brand templates, resize): say "Some Canva tools need Canva Pro (autofill, brand templates, resize) and your plan does not include this one. I will not work around it."
- Anything else: report the tool's own text.

## Card and record (after each created or changed design)

Check with `sh .agents/skills/afe-modules/scripts/modules.sh` that `graft-canva/design-card` is on, then show:

````
```afe:design-card
{"id": "<design id>", "title": "<title>", "url": "<the edit link>", "format": "Instagram post", "status": "created", "brief": "<the goal, one line>"}
```
````

`status` is `created`, `edited` or `exported`. `url` and `thumbnailUrl` must be `https` on canva.com: Canva's thumbnails are usually on another host, then leave `thumbnailUrl` out. Then record it: read the old row with `graft_data_get` (collection `designs`, the key below), run

```sh
node .agents/skills/canva-design/scripts/record.ts '<the card JSON>' '<the old row JSON, if any>'
```

(it adds the times and prints `{"key","value"}`; if it prints a problem, fix the card) and call `graft_data_put` with collection `designs`, that `key` and that `value`.
