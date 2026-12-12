# Make Room

A local 3D design app that people and AI agents both draw in. Homes first, anything else too.

```bash
pnpm install
pnpm dev      # the local core and the editor with hot reload, at localhost:5173
pnpm start    # build the editor and run Make Room from the core, at localhost:4646
pnpm desktop  # build and open Make Room as a desktop app (Electron)
pnpm package  # build Make Room.app and .dmg files into apps/desktop/release
pnpm check    # lint, typecheck, tests
```

Make Room is becoming a desktop app. It has three parts:

- **Core** (`packages/server`): a process on your computer that owns the design files, undo and checks, and serves agents over MCP at `http://localhost:4646/mcp`.
- **Editor** (`apps/web`): the window. It talks to the core through one small interface, `apps/web/src/backend.ts`.
- **Shell** (`apps/desktop`): an Electron app. It runs the core in its own process, restarts it if it crashes, and shows the editor in a window. Designs go in `~/Documents/Make Room`.

The editor has a second backend that needs no core: it saves to a folder you pick in Chrome or Edge (`apps/web/src/local`). Open the editor with `?backend=folder` to use it while a core is running.

By hand: select, drag to move (snaps flush to walls; Shift for free), R to turn, draw walls in Plan (W, click, type a length, Enter), click a wall to add a door (D) or window (N), measure (M), add parts from the Parts tab by click or drag, edit anything in the right panel, ⌘Z and ⇧⌘Z.

Layout:

- `packages/engine` parts, units, `.makeroom` markup, geometry and checks
- `packages/packs` built-in parts and materials (homes pack)
- `packages/server` the core: files, live sync, MCP tools
- `apps/web` the editor: Home, 3D and Plan views, and the two backends

## Connect an agent

Agents draw directly in Make Room over MCP while it's open. Home shows the setup for each agent.

### Codex

In Make Room, open **Home → Connect an agent** and click **Connect** next to **Codex**. This uses the Codex CLI to register Make Room.

If you use the desktop app without the CLI, open **Settings → MCP servers → Add server**. Name it `make-room`, choose **Streamable HTTP**, and enter `http://localhost:4646/mcp`. Save and select **Restart**.

You can also register Make Room from a terminal where `codex` is available.

```bash
codex mcp add make-room --url http://localhost:4646/mcp
```

Keep Make Room open, restart your Codex client, and use `/mcp` to check that `make-room` is connected.

### Claude Code

```bash
claude mcp add --transport http make-room http://localhost:4646/mcp
```

Tools: `list_files`, `create_file`, `open_file`, `list_types`, `define_type`, `create`, `update`, `delete`, `find`, `measure`, `check`, `screenshot`, `import_plan`, `export`, `undo`. The editor follows the agent to the design it opens, shows its name while it draws, and can undo its whole run.

With the folder backend there is no MCP. Agents edit the `.makeroom` files instead; Make Room writes `MAKEROOM.md` (a guide to the format) and `checks/` (problems and pictures) into the folder for them.

## Tracing and sharing

- **Import a plan** on Home takes a picture (a brochure plan), a `.makeroom` file, or a Make Room web viewer file. A picture opens ready to scale: click two points you know the distance between and type it. Then trace with the Wall tool.
- **Export** saves to `exports/` in your folder: a one-file web viewer (3D, room names, top view, works offline and on phones, and carries the design so it can be imported again), a PNG, a one-page plan PDF, a parts list CSV, a GLB for other 3D apps, or a template on Home.
- A newly picked, empty folder gets two samples: a 2BHK and a bookshelf made from a recipe part.

## Speed

`pnpm exec tsx bench/speed.ts` checks these targets on the 3 bedroom flat template. Make Room must be running with that design open.

| Check                                       | Target |
| ------------------------------------------- | ------ |
| Rebuild the scene after a change            | 50 ms  |
| Run every check                             | 30 ms  |
| Edit round trip through the server          | 30 ms  |
| Edit shows, end to end (engine + server)    | 100 ms |
| Edit to painted frame in Chrome (dev build) | 100 ms |
| Open the design to its first 3D frame       | 1 s    |
| Agent screenshot, 1200 × 800                | 1 s    |

## Showcase

`bench/draw-2bhk.mjs` acts as an agent: it draws the 2 bedroom flat over MCP, checks it and takes screenshots.

![A 2 bedroom flat in 3D](docs/showcase/2bhk-3d.png)

## License

Make Room is free software under the [GNU General Public License, version 3 or later](LICENSE). Copyright © 2026 Syed Fazle Rahman.

You may use, change and share it. A changed version you share must stay under the same license.

The license covers the code. The Make Room name and icon are covered by [TRADEMARKS.md](TRADEMARKS.md): a changed version needs its own name and icon.
