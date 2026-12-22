# graft-canva

A [Graft](#what-is-a-graft) for Agent-For-Everyone (AFE) that turns an idea into a Canva design, composed layer by layer with **Canva's own MCP server**. You sign in to your Canva account; this Graft stores no key and no token.

- **Brief interview**: the `canva-brief` skill asks what you need (format, audience, text, look) before anything is made.
- **Design cards in the chat**: each design shows with **Open in Canva** and **Refine** buttons.
- **Designs list**: a sidebar page with the designs made in your chats, to open, refine again or remove.
- **Designed, not generated**: the assistant writes the design as code (drawings, real lettering, Canva elements you give it) and places it in Canva as separate layers you can move, resize and recolour. Canva's own AI generation is used only when you ask for it.
- **Nothing saved without you**: you see a draft and approve it before it is kept.
- **Two skills**: `canva-brief` (the confirmed brief) and `canva-design` (the design and its iterations).

## What is a Graft

A repository that adds capabilities and, optionally, UI to AFE: skills, tools, and an `afe.yaml` that declares modules. This one declares Canva's server in `.mcp.json` and two modules (`design-card`, `designs`).

## Install

You need a running AFE (version in `afe.yaml`) and a Canva account.

1. Add the Graft: `afe add <this repository's git URL>` (or from a folder: `afe add .`). In the app: Grafts page, Browse or Add.
2. Open the **MCP** module, find **Canva** under this Graft and press **Sign in**. The Graft cannot be loaded in a chat until you are signed in.
3. Load the Graft in a chat (the Canva server comes with it), reload the chat if it was already open, then ask for a design. The skills never call a Canva tool before the server is there.

Canva's server cannot search Canva's library: paste the link of an element you like and the assistant places it (Pro elements need Canva Pro). Big words are drawn from [Google Fonts](https://fonts.google.com), so ask the assistant to change them.

Some Canva tools need Canva Pro (autofill, brand templates, resize); the assistant tells you when a tool fails for your plan and does not work around it.

## Privacy

`.mcp.json` declares one server, `https://mcp.canva.com/mcp`, with no `env`, no header and no key. A test fails if a secret-shaped value or a second server appears. Everything you send goes to Canva through that server, under your own account. Fonts are downloaded from Google Fonts by the assistant's script; only the name of the font is sent.

## Develop

Everything is offline: the Canva server is a fake over stdio and the agent a scripted one. See [CONTRIBUTING.md](CONTRIBUTING.md) and `AGENTS.md`.

```bash
bun install --frozen-lockfile --ignore-scripts
just verify   # afe check, specs, types, unit, component, e2e
```

## Licence

[MIT](LICENSE)
