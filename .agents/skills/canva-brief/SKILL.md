---
name: canva-brief
description: Use when the user wants a Canva design (a post, poster, flyer, presentation, logo, card…) from an idea. Interviews them with clickable questions, writes a brief they confirm, then hands over to canva-design. No Canva tool is called before the brief is confirmed.
---

# Canva brief

Turn a vague idea into a confirmed brief. This skill calls **no Canva tool**: the tools of Canva's server only come in `canva-design`, after the user confirmed the brief.

## 1. Is Canva ready?

Canva's tools exist in the chat only after the user signed in to Canva and the chat loaded this Graft (the server comes with it). Do not conclude from the tool list alone: if no tool named `edit_design` is listed, call one Canva tool first. Only if none answers, say exactly:

> Sign in to Canva: MCP module, Canva under this Graft, Sign in, then reload the chat.

and stop; do not try anything else. Never ask the user for a password or a token.

## 2. Interview

Use the question tool, **one call per round**, at most **4 questions** per round, **2 to 5 options** each, the **recommended option first**. Skip what the user already said. Typical rounds:

1. What is it for, which format (Instagram post, poster, A4 flyer, presentation, logo…), any size.
2. The mood, the colours, the fonts (offer "you choose" as an option). Do not ask how it is made: `canva-design` composes it, and Canva generates it only when the user asked for that; then write it in `notes`.
3. The text that goes on it and the pictures (offer "you write it" and "you draw it" as options; a link to an element of Canva's library is welcome).

Free details go in `notes`. Never invent facts, names, prices or dates: ask.

## 3. Write the brief

The brief is JSON: `{ goal, audience, format, size?, mood, colors[], fonts[], text, images[], notes }`; `goal`, `format` and `text` are required, the rest may be empty. Save it with the script (the file lands in the chat folder; a bad brief prints what is wrong and writes nothing):

```sh
node .agents/skills/canva-brief/scripts/brief.ts brief.md < brief.json
```

## 4. Confirm

Show the Markdown the script printed and ask with the question tool: "Confirm the brief" (recommended) or "Change something". If they change something, update the JSON, run the script again, ask again. **Only after "Confirm"** load `canva-design` and follow it. A confirmation of the brief is not a confirmation of later changes: `canva-design` asks again for each change.
