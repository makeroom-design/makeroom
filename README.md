<p align="center">
  <img src="apps/desktop/build/icon.png" width="96" alt="Make Room icon">
</p>

<h1 align="center">Make Room</h1>

<p align="center">
  Design any space with your agent.<br>
  A free, open-source floor plan and 3D home design app for Mac.<br>
  Draw it by hand, or let Claude Code, Cursor or Codex draw it over MCP.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#connect-an-agent-mcp-server">Connect an agent</a> ·
  <a href="#how-it-compares">Compare</a> ·
  <a href="#questions">Questions</a> ·
  <a href="#private-by-default">Privacy</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="mailto:hello@makeroom.design">Contact</a>
</p>

<p align="center">
  <a href="https://github.com/makeroom-design/makeroom/releases"><img src="https://img.shields.io/github/v/release/makeroom-design/makeroom?label=release&color=2f7f73" alt="Latest release"></a>
  <a href="https://github.com/makeroom-design/makeroom/releases"><img src="https://img.shields.io/github/downloads/makeroom-design/makeroom/total?color=2f7f73" alt="Downloads"></a>
  <a href="#install"><img src="https://img.shields.io/badge/macOS-13%2B%20Apple%20silicon-black" alt="macOS 13 or later, Apple silicon"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue" alt="License: GPL 3.0 or later"></a>
</p>

<p align="center">
  <img src="docs/landing/2bhk-3d.png" width="860" alt="Make Room showing a 2 bedroom flat in 3D, with its rooms and parts listed on the left">
</p>

Make Room is floor plan and home design software for Mac. Use it to plan a home, a single room, an interior, an office or a shop.

Draw a floor plan or a room layout by hand, or ask Claude Code, Cursor or Codex to draw it. You both work on the same design at the same time. Every wall, door and piece of furniture has a real size, so you can check that things fit and then walk through the rooms.

## What it does

- **Draw at real sizes.** Walls, doors, windows and furniture, in feet or metric. Type a length and the wall is that long.
- **See it three ways.** Plan from above, 3D, and Walk, which puts you inside at eye height.
- **Draw with your agent.** If Claude Code, Cursor or Codex is on your Mac, connect it with one click. Ask in that agent, in plain words, and watch the design change. You can undo an agent's latest run in one click, until you make an edit of your own.
- **Find what does not fit.** Make Room flags parts that overlap, a door whose swing is blocked, a part that goes into a wall, and a tight walkway, 18 in to 3 ft, between two large pieces in the same room.
- **Start from a template.** 15 of them: homes, single rooms, places of work, and things built from shapes, such as a fitted wardrobe or a deck.
- **Trace a floor plan.** Import a picture of a plan, mark one distance you know, and trace the walls to scale.
- **Share it.** Export a 3D viewer as one HTML file that opens in a current browser, a picture, a one-page plan as a PDF, a parts list, or a GLB model for other 3D apps.

<p align="center">
  <img src="docs/landing/2bhk-plan.png" width="430" alt="The same flat as a floor plan, with room names and sizes">
  <img src="docs/landing/2bhk-walk.png" width="430" alt="The flat's living room seen from inside, at eye height">
</p>

## Install

Make Room is free. It needs macOS 13 or later on Apple silicon (M1 or newer).

1. Open the [latest release](https://github.com/makeroom-design/makeroom/releases/latest) and download the `.dmg` file under Assets.
2. Open it and drag Make Room to Applications.
3. Open Make Room from Applications.

Releases are signed with an Apple Developer ID and notarized by Apple. The app checks for updates and shows what changed. A new version downloads only when you press Download and install.

## Connect an agent (MCP server)

You do not need an agent. Everything can be drawn by hand.

Make Room has an MCP server built in. It starts with the app, and it is how an agent reads and changes your designs.

Claude Code, Cursor and Codex are separate apps, with their own accounts and prices. Make Room has no chat of its own: you ask in your agent.

Install one first, from its maker. Claude Code is not the Claude chat app: it is a separate tool that adds a `claude` command, and that command is what Make Room looks for. Codex is found by its `codex` command, and Cursor by its app in Applications.

1. Open Make Room. On Home, open **Connect an agent** and press **Connect** next to your agent. An agent Make Room cannot find shows as not installed and has no Connect button.
2. Quit your agent and open it again. It loads Make Room only when it starts, so a chat that is already open will not see it.
3. Ask there, with Make Room running:

```text
Draw a 1 bedroom flat of about 600 sq ft in Make Room.
```

To connect Claude Code or Codex from a terminal, these add the same entry the Connect button does:

```bash
claude mcp add --transport http --scope user make-room http://localhost:4646/mcp
```

```bash
codex mcp add make-room --url http://localhost:4646/mcp
```

Cursor has no command. The Connect button writes Make Room into `~/.cursor/mcp.json`, and Cursor may ask you to approve the new server in its own settings.

Any other agent that supports MCP over Streamable HTTP can use the Make Room MCP server at the same address: `http://localhost:4646/mcp`.

Make Room stays in the menu bar after you close its window, and a connected agent can still draw. To stop it, choose **Quit Make Room** from the menu bar icon.

## How it compares

Make Room is an alternative to these apps when the job is laying out a home or a room at real sizes. Prices and plans change, so check each maker's site.

| App           | Price                               | Open source           | Where it runs               |
| ------------- | ----------------------------------- | --------------------- | --------------------------- |
| **Make Room** | Free                                | Yes, GPL 3.0 or later | Mac app, Apple silicon      |
| Sweet Home 3D | Free                                | Yes, GPL              | Windows, Mac and Linux apps |
| SketchUp      | Paid plans, with a free web version | No                    | Web, Windows and Mac        |
| Floorplanner  | Free plan, paid plans for more      | No                    | Web                         |
| RoomSketcher  | Free plan, paid plans for more      | No                    | Apps and web                |
| Planner 5D    | Free plan, paid plans for more      | No                    | Web and apps                |

What Make Room adds is the agent. Its MCP server lets Claude Code, Cursor or Codex draw and change the same design you have open, and it checks the result for overlaps, blocked doors and tight walkways.

What it does not do: it has no Windows, Linux, web or phone version, and no photo-real renders.

## Questions

### Is there free floor plan software for Mac?

Yes. Make Room is free and open source. It needs macOS 13 or later on Apple silicon. There is no account, no trial and no paid plan.

### Can an AI agent draw a floor plan?

Yes. Connect Claude Code, Cursor or Codex, then ask in plain words, for example "Draw a 2 bedroom flat of about 800 sq ft in Make Room". The agent draws walls, doors, windows and furniture at real sizes. You can change anything by hand afterward.

### Does it work with ChatGPT or the Claude chat app?

Not with a chat app in a browser. Make Room listens on your Mac only, so the agent must run on your Mac. Claude Code, Cursor and Codex do.

### Does it work without internet?

Yes, for drawing by hand. Your designs are files on your Mac. An agent needs its own connection, and the update check needs GitHub.

### Does it run on Windows, Linux or an Intel Mac?

No. Make Room is a Mac app for Apple silicon, M1 or newer.

## Private by default

- **Your designs are files on your Mac**, in `~/Documents/Make Room` or a folder you choose. Each design is one `.makeroom` file.
- **No account and no analytics.**
- **The part agents talk to listens on this Mac only.** Other computers cannot reach it. Any program on this Mac can, with no password, while Make Room is running. A web page from another site cannot.
- **The downloaded app checks GitHub for updates** when it opens, every six hours while it runs, and when you ask. GitHub sees your IP address and a random ID saved on your Mac, which stays the same between checks. Nothing from your designs is sent.
- **Your agent may send things to its own service:** what you ask it, and what it reads from your designs to answer. Whether it does depends on the agent, and is under its terms. Make Room does not send it.

The full list of what is stored and sent is in [docs/PRIVACY.md](docs/PRIVACY.md).

## Build it yourself

You need Node 24 and pnpm.

```bash
pnpm install
```

```bash
pnpm desktop
```

`pnpm check` runs lint, types and tests. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains how the code is laid out.

To send a fix or a feature, read [CONTRIBUTING.md](CONTRIBUTING.md) first.

Official builds come only from this repository's releases. A changed version you share needs its own name and icon: see [TRADEMARKS.md](TRADEMARKS.md).

## Help

- Something is not working, or you have an idea: [SUPPORT.md](SUPPORT.md).
- A security problem: [SECURITY.md](SECURITY.md).
- Anything private: [hello@makeroom.design](mailto:hello@makeroom.design).

## License

Make Room is free software under the [GNU General Public License, version 3 or later](LICENSE). Copyright © 2026 Syed Fazle Rahman.

You may use, change and share it. A changed version you share must stay under the same license.

The license covers the code. The Make Room name and icon are covered by [TRADEMARKS.md](TRADEMARKS.md): a changed version needs its own name and icon.
