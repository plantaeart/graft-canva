# graft-canva

A [Graft](#what-is-a-graft) for Agent-For-Everyone (AFE) that turns an idea into a Canva design with **Canva's own MCP server**. You sign in to your Canva account; this Graft stores no key and no token.

- **Brief interview**: the `canva-brief` skill asks what you need (format, audience, text, look) before anything is made.
- **Design cards in the chat**: each design shows with **Open in Canva** and **Refine** buttons.
- **Designs list**: a sidebar page with the designs made in your chats, to open, refine again or remove.
- **Two skills**: `canva-brief` (the confirmed brief and candidates) and `canva-design` (the chosen design and its iterations).

## What is a Graft

A repository that adds capabilities and, optionally, UI to AFE: skills, tools, and an `afe.yaml` that declares modules. This one declares Canva's server in `.mcp.json` and two modules (`design-card`, `designs`).

## Install

You need a running AFE (version in `afe.yaml`) and a Canva account.

1. Add the Graft: `afe add <this repository's git URL>` (or from a folder: `afe add .`). In the app: Grafts page, Browse or Add.
2. Open the **MCP** module, find **Canva** under this Graft and press **Sign in**. The Graft cannot be loaded in a chat until you are signed in.
3. Load the Graft in a chat (the Canva server comes with it), reload the chat if it was already open, then ask for a design. The skills never call a Canva tool before the server is there.

Some Canva tools need Canva Pro (autofill, brand templates, resize); the assistant tells you when a tool fails for your plan and does not work around it.

## Privacy

`.mcp.json` declares one server, `https://mcp.canva.com/mcp`, with no `env`, no header and no key. A test fails if a secret-shaped value or a second server appears. Everything you send goes to Canva through that server, under your own account.

## Develop

Everything is offline: the Canva server is a fake over stdio and the agent a scripted one. See [CONTRIBUTING.md](CONTRIBUTING.md) and `AGENTS.md`.

```bash
bun install --frozen-lockfile --ignore-scripts
just verify   # afe check, specs, types, unit, component, e2e
```

## Licence

[MIT](LICENSE)
