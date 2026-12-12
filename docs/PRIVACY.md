# Privacy

Make Room works on your Mac. It has no account, no analytics and no tracking. This page lists everything that is stored and every request that leaves your Mac.

## What is stored, and where

| What | Where |
| --- | --- |
| Your designs, one `.makeroom` file each | `~/Documents/Make Room`, or the folder you choose |
| Floor plan pictures you import, and what you export | The `assets` and `exports` folders inside that folder |
| Settings: your designs folder, a version you chose to skip, the last version you ran | `~/Library/Application Support/Make Room/settings.json` |

Nothing is uploaded. To move to another Mac, copy the designs folder.

## What leaves your Mac

One request: **the update check.**

- **When.** A few seconds after the app opens, every six hours while it runs, and when you choose Check for Updates.
- **Where.** This project's releases on GitHub.
- **What it carries.** The address of the release list and a standard line naming the app and its version. No account, no identifier, nothing about you or your designs.
- **What follows.** If a newer version exists, the app shows a note. Nothing downloads until you press Download and install. The download comes from GitHub.

GitHub sees your IP address, as any website does, under [its own privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

There is no other request. The app loads no fonts, pictures or scripts from the internet.

## Your agent

When you connect Claude Code, Cursor, Codex or another agent, it talks to Make Room on your Mac, at `localhost:4646`. That address cannot be reached from other computers.

- **What your agent can do.** Read and change the designs in your designs folder, take pictures of them, and export them. It can also bring a picture of a floor plan into a design from anywhere on your Mac, when you or it names the file. Only pictures are read this way, and the copy goes into your designs folder.
- **What goes to your agent's maker.** What you type to your agent, and what your agent reads from Make Room to answer you, go to that agent's service under its own terms. Make Room does not send anything there itself and never sees your agent's account.
- **Connecting.** Pressing Connect adds Make Room's address to that agent's settings on your Mac. Nothing else in those settings is changed.

## Sharing a design

A design leaves your Mac only when you send a file yourself. An exported viewer is one file that carries the design inside it, so anyone you send it to gets the whole design.

## The website

The website is separate from the app. This page covers the app.

## Questions

Write to [hello@makeroom.design](mailto:hello@makeroom.design).

## Changes

A change to what the app stores or sends is written in [CHANGELOG.md](../CHANGELOG.md) and on this page.
