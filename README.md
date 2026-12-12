<p align="center">
  <img src="apps/desktop/build/icon.png" width="96" alt="Make Room icon">
</p>

<h1 align="center">Make Room</h1>

<p align="center">
  Design any space with your agent.<br>
  A free, open-source 3D design app for Mac that you and your AI agent draw in together.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#connect-an-agent">Connect an agent</a> ·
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

Draw a floor plan by hand, or ask Claude Code, Cursor or Codex to draw it. You both work on the same design at the same time. Every wall, door and piece of furniture has a real size, so you can check that things fit and then walk through the rooms.

## What it does

- **Draw at real sizes.** Walls, doors, windows and furniture, in feet or metric. Type a length and the wall is that long.
- **See it three ways.** Plan from above, 3D, and Walk, which puts you inside at eye height.
- **Draw with your agent.** Connect Claude Code, Cursor or Codex with one click. Ask in plain words and watch the design change. You can undo everything the agent did in one step.
- **Find what does not fit.** Make Room flags parts that overlap, a door that cannot open, anything pushed through a wall, and walkways under 3 ft.
- **Start from a template.** 15 of them: homes, single rooms, places of work, and things built from shapes, such as a fitted wardrobe or a deck.
- **Trace a floor plan.** Import a picture of a plan, mark one distance you know, and trace the walls to scale.
- **Share it.** Export a 3D viewer in one file that opens in any browser, a picture, a one-page plan as a PDF, a parts list, or a 3D model for other apps.

<p align="center">
  <img src="docs/landing/2bhk-plan.png" width="430" alt="The same flat as a floor plan, with room names and sizes">
  <img src="docs/landing/2bhk-walk.png" width="430" alt="The flat's living room seen from inside, at eye height">
</p>

## Install

1. Download the `.dmg` from the [latest release](https://github.com/makeroom-design/makeroom/releases/latest).
2. Open it and drag Make Room to Applications.

Make Room is free. It needs macOS 13 or later on Apple silicon (M1 or newer).

Releases are signed with an Apple Developer ID and notarized by Apple, so macOS opens them without a warning. The app tells you when a newer version is out and what changed in it. Nothing downloads until you say so.

## Connect an agent

Open Make Room. On Home, open **Connect an agent** and press **Connect** next to Claude Code, Cursor or Codex. Then ask in your agent, with Make Room open:

```text
Draw a 1 bedroom flat of about 600 sq ft in Make Room.
```

To connect from a terminal:

```bash
claude mcp add --transport http make-room http://localhost:4646/mcp
```

```bash
codex mcp add make-room --url http://localhost:4646/mcp
```

Any other agent that supports MCP can use the same address: `http://localhost:4646/mcp`.

You do not need an agent. Everything can be drawn by hand.

## Private by default

- **Your designs are files on your Mac**, in `~/Documents/Make Room` or a folder you choose. Each design is one `.makeroom` file.
- **No account, no analytics, no tracking.**
- **The part agents talk to listens on this Mac only.** Other computers on your network cannot reach it.
- **One request leaves your Mac:** the update check. When the app opens, and every six hours while it runs, it asks this repository's releases on GitHub whether a newer version exists. The request carries nothing about you or your designs.
- **What you ask your agent goes to your agent**, under its own terms. It does not pass through Make Room.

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
