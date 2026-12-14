# Privacy

Make Room needs no account and has no analytics. Your designs stay on your Mac unless you send a file, your agent sends what it reads, or the designs folder is inside a folder that syncs, such as iCloud Drive or Dropbox. This page covers what the Mac app stores and what it sends.

## What is stored, and where

In your designs folder, which is `~/Documents/Make Room` unless you choose another:

| What | Where in that folder |
| --- | --- |
| Your designs, one `.makeroom` file each | The folder itself |
| Pictures you import, such as a floor plan to trace | `assets` |
| What you export | `exports` |
| A small picture of each design, shown on Home | `.thumbs` |
| Designs you deleted | `.trash` |
| Templates you saved | `.templates` |
| A marker that Make Room has already checked this folder for sample designs | `.seeded` |

In `~/Library/Application Support/Make Room`:

| What | Where in that folder |
| --- | --- |
| Your designs folder, a version you chose to skip, the last version you ran, and that you chose not to be asked again about moving the app to Applications | `settings.json` |
| A random ID used by the update check, described below | `.updaterId` |
| View choices, such as the last view you used and whether room names show, and that the welcome has been shown | The app's own browser storage |

A downloaded update is kept in `~/Library/Caches`. It can stay there after it is installed.

Deleting a design moves its `.makeroom` file to `.trash` and removes its small picture. Pictures you imported into it and files you exported from it stay where they are until you delete them yourself.

If your designs folder is inside a folder that syncs, such as iCloud Drive or Dropbox, that service copies your designs. Make Room has no part in that.

To move to another Mac, copy the whole designs folder.

## What Make Room sends

The app you download sends one kind of request by itself: **the update check.** A copy built from source does not check.

- **When.** About eight seconds after the app opens, every six hours while it is running, and when you choose Check for Updates.
- **Where.** This project's releases on GitHub. Each check asks for the list of releases and for the small file that describes the newest one.
- **What it carries.** A random ID that was made on the first check and is saved on your Mac, sent as `x-user-staging-id`, and the fixed name `electron-builder`. No account, and nothing from your designs.
- **What GitHub learns.** Your IP address, as any website does, and that ID. Because the ID stays the same, GitHub can tell that later checks come from the same copy of Make Room. The request goes to GitHub. Make Room has no server of its own. GitHub's handling is under [its own privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
- **What follows.** If a newer version exists, the app shows a note with what changed. The new version is downloaded from GitHub only after you press Download and install.

The ID comes from the update library Make Room uses. The library would use it to decide which copies get an update first, if a release were ever sent to only a share of people. Make Room's releases go to everyone at once.

Closing the window does not stop the checks, because Make Room keeps running in the menu bar. To stop them, choose Quit Make Room from the menu bar icon.

The app loads no fonts, pictures or scripts from the internet. Links such as See all changes open in your own browser.

## Your agent

Agents are separate apps. When you connect Claude Code, Cursor, Codex or another agent, it talks to Make Room on your Mac at `http://localhost:4646/mcp`.

- **Who can reach that address.** Other computers cannot. Any program running on this Mac can, with no password, for as long as Make Room is running. Requests from web pages on other sites are refused.
- **What an agent can do.** Read, create, change and export the designs in your designs folder, and take pictures of them. That covers every design in the folder, not only the one on your screen.
- **Pictures from elsewhere on your Mac.** An agent can ask Make Room to bring a PNG, JPEG, WebP or GIF into a design from any path Make Room is allowed to read, when you or the agent names the file. Make Room reads the file it is pointed at, keeps it only if it is one of those picture types, and puts the copy in `assets`.
- **What may go to your agent's maker.** What you type to your agent, and what the agent reads from Make Room to answer you, including your designs and pictures of them. Whether these leave your Mac depends on the agent and how it is set up, and is under its own terms. If they are sent, your agent sends them. Make Room does not, and it does not read your agent's account.
- **Seeing which agents are set up.** When Home opens, Make Room reads each agent's settings file on your Mac to see whether it already has Make Room: `~/.claude.json`, `~/.cursor/mcp.json` and Codex's `config.toml`. It looks only for its own entry and keeps nothing from them.
- **Connecting.** Pressing Connect adds or replaces an entry named `make-room` in that agent's settings on your Mac, and removes an older entry named `shape` if there is one. For Claude Code and Codex, Make Room runs their own commands to do this. For Cursor, it rewrites `~/.cursor/mcp.json` and keeps your other entries. If a command reports an error, Make Room shows that text.

Closing the window leaves Make Room in the menu bar, and a connected agent can still read and change designs. Quit Make Room to stop that.

## Sharing a design

A design leaves your Mac when you send a file to someone, when your agent sends what it read, or when a sync service copies the designs folder.

An exported viewer is one HTML file with the design inside it: the 3D model and the design itself, which Make Room can open again. Anyone you send it to gets all of that. Pictures you imported are not inside it.

## The website

The website is separate from the app. This page covers the app.

## Questions

Write to [hello@makeroom.design](mailto:hello@makeroom.design).

## Changes

A change to what the app stores or sends is written in [CHANGELOG.md](../CHANGELOG.md) and on this page.
