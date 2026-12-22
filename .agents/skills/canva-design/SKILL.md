---
name: canva-design
description: Use after canva-brief, or when the user asks to change a design already made with Canva. Composes the design with code (drawings, real lettering, Canva elements) and puts it in Canva as separate, editable layers; Canva's own generation only when the user asks for it. Shows a draft, saves it once approved, then iterates, with a design card each time.
---

# Canva design

The method here; the tools are Canva's own. Canva's tools exist in the chat only after the user signed in and the chat loaded this Graft (the server comes with it): if `edit_design` is not listed, call one Canva tool before saying so; if none answers, say exactly "Sign in to Canva: MCP module, Canva under this Graft, Sign in, then reload the chat." and stop.

**Never create, edit, export, comment or delete a design before the user confirmed the brief (`canva-brief`) or, later, the change you describe in one sentence. Never save a draft the user has not seen and approved.**

**You are the designer: compose, do not generate.** `create_design` and `generate_image` are only for a user who asks for Canva's AI in their own words; then say it is generated.

## Compose

1. Read `references/look.md`, decide the idea and write it in three lines: the one idea, the palette, the typefaces.
2. Write `design.mjs` in the chat's `outputs/` (the toolkit is below), build it, and fix what it reports. Commands run from this Graft's folder; `$OUT` is the absolute path of `outputs/`, never write in the Graft:
   ```sh
   node .agents/skills/canva-design/scripts/compose.ts build "$OUT/design.mjs" "$OUT/design"
   ```
   Look at `$OUT/design/preview.svg` as a picture when you have a way to turn it into one, and correct it before going on.
3. Make an empty page: `import_design_from_url` with `https://raw.githubusercontent.com/plantaeart/graft-canva/main/assets/blank.pdf` (a public file of this Graft) and the title as `name`. Then `read_design` with `open_transaction`, `edit_design` with one `add_page` operation (the `width`, `height` and `background_color` of the design), `edit_design` with `finalize: "commit"`, and `merge_designs` (`modify_existing_design`, `delete_pages` `[1]`) to remove the first page. The confirmed brief covers this step.
4. Upload each drawing `build` listed: one `create_upload_url` per drawing (an address works once), then
   ```sh
   node .agents/skills/canva-design/scripts/compose.ts upload "$OUT/design" <drawing> '<uploadUrl>'
   ```
5. `read_design` with `open_transaction` gives the page id. Print the operations and pass them, unchanged and in that order, to one `edit_design` with `finalize: "keep_open"`:
   ```sh
   node .agents/skills/canva-design/scripts/compose.ts insert "$OUT/design" <page id>
   ```
   With live texts, the answer lists the new elements in the same order: give their ids to `compose.ts style "$OUT/design" <text>=<element id> …` and send those operations the same way.
6. Look at the thumbnail the tool returned, **as a critic**: read every word, check the edges, the overlaps, the contrast, and `references/look.md`. A "Canva" mark or a criss-cross over an element means it needs a paid plan: replace it with a drawing or another element. Fix what is wrong now, on the draft: change `design.mjs`, build, upload what changed, then `delete_element` the old layer and insert the new one, or `update_fill` when only the drawing changed. Later layers cover earlier ones; `layer_element` moves one to the `front` or the `back`.
7. Show the user the draft and ask with the question tool: "Save it" or "Change something". Saved: `finalize: "commit"`. Refused: `finalize: "cancel"`, and say an empty page stays in their Canva that they can delete.
8. Show the card and record it (below). Say what they can change by hand in Canva: move, resize and recolour every layer, retype live texts. Lettering is drawn: they ask you to change its words.

### The toolkit

`design.mjs` exports one function. Coordinates are page pixels, 0,0 is the top left, layers go from the bottom up. Draw with code: loops, functions and `d.random(seed)` (the same seed always draws the same thing).

```js
export default async (d) => {
	d.page({ title: 'Autumn market', width: 1728, height: 2304, background: '#efe3c8' });
	const face = await d.font('Caprasimo'); // any Google Fonts family: d.font(family, weight = 400, italic = false)
	d.rect('ground', { x: 0, y: 1800, width: 1728, height: 504 }, '#2f4a3a');
	// SVG markup; its coordinates run from 0,0 to the box's width,height. One layer per thing the user may want to move.
	d.drawing('pear', { x: 300, y: 700, width: 800, height: 1000, rotation: -6 }, `<path fill="#c98a2b" d="M400 60 C…Z"/>`);
	const size = face.fit('Market', 1500); // the size at which the word is 1500 wide
	d.drawing('title', { x: 114, y: 120, width: 1500, height: size }, face.path('Market', { x: 0, y: size * 0.8, size, fill: '#b23a24', anchor: 'start', tracking: 0 }));
	d.element('leaf', { x: 1200, y: 300, width: 300, height: 360 }, 'MA…'); // an id of Canva's library or of the user's uploads
	d.live('date', 'Saturday 4 October', { x: 114, y: 2100, width: 900, size: 56, color: '#efe3c8', bold: true, align: 'start' });
};
```

- `drawing` takes paths, shapes, groups, clips, masks and gradients; no `<text>`, `<image>` or `<filter>`. What passes the box is cut.
- `font` also gives `width(text, size, tracking)`. Use drawn lettering for everything whose look matters; `live` text is set in Canva's default font: keep it for a detail the user will retype, or leave it out.
- `element`: Canva's server cannot search its library. Use one when the user gives a link or an id (the part starting with `MA`), or asks for their own uploads (`list_folder_items`); `get_assets` gives its real proportions.

## Generate, only on request

`create_design` with the confirmed brief, then `get_create_design_async_job` with the `job_id` and the `continuation_token` until it is done. Canva saves it by itself: give the link and show the card.

## Iterate

Ask what to change. Say the change in one sentence and get a yes (question tool) **before** any tool call. Then `read_design` with `open_transaction`, `edit_design` with the operations and `finalize: "keep_open"`, show the draft, and commit once approved.

- The user may have changed the design by hand: work from the elements `read_design` lists (a drawing keeps its layer name as its description) and touch only what was asked. Never rebuild the page.
- Drawn words, a shape or its colours: change `design.mjs`, build, upload the changed drawing, then `update_fill` on its element. A live text: `replace_text` and `format_text`.
- Another size: a new page composed for that size. `resize_design` needs Canva Pro.
- A failed step (a tool error, or an operation whose status is not `applied_unverified`): send `finalize: "cancel"`, never commit, tell the user the error as the tool gave it and that nothing was changed. **Never say a design was changed when the tool answered an error.** Do not retry the same transaction.
- Export only when the user asks: `get_export_formats`, then `export_design` with the design id and a format. The links expire: give them at once, do not store them.

## Errors

- Authorisation (not signed in, expired): say "Canva did not accept the request. Reload the chat first: that is often enough. If it still fails, the sign-in expired. Sign in again: open the MCP module, find Canva under this Graft, press Sign in, then reload the chat. I will not retry until then." and stop; no retry loop.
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
