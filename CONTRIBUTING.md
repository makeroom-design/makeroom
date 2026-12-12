# Contributing to Make Room

Thanks for wanting to help. Bug reports, ideas and code are all welcome.

## Report a bug or suggest something

Open an [issue](https://github.com/makeroom-design/makeroom/issues/new/choose). The forms ask for what is needed to act on it.

For a security problem, do not open an issue. See [SECURITY.md](SECURITY.md). For anything private, write to [hello@makeroom.design](mailto:hello@makeroom.design).

## Change the code

1. Read [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). It says how the code is laid out and how to run it.
2. For anything bigger than a small fix, open an issue first and say what you plan. It saves you from building something that will not be merged.
3. Make the change on a branch.
4. Run the checks:

   ```bash
   pnpm check
   ```

5. If you changed the app's start-up, windows or menus, also run:

   ```bash
   pnpm test:app
   ```

6. Open a pull request.

## What makes a pull request easy to merge

- **One change.** A fix and an unrelated clean-up are two pull requests.
- **A test** for a bug you fixed or a behavior you added, where one can be written.
- **A line in `CHANGELOG.md`** under `## [Unreleased]` when people who use the app will notice the change. Write it for them, not for developers.
- **Words people use.** Text in the app says the concrete thing. "Nothing saved yet in this folder" is better than "No data".
- **No new dependency** without a reason in the pull request. Everything the app ships with must have a license that works with the GPL.

## What Make Room is, and is not

Make Room is a fast, simple tool for drawing spaces at real sizes, by hand or with an agent. It is not a drafting tool for construction drawings, and it has no accounts and no cloud. Changes that keep it small and local fit best.

## Your contribution's license

Make Room is licensed under the GPL, version 3 or later. By opening a pull request you agree that your contribution is under the same license.

## Releases

Only the maintainer makes releases. [docs/RELEASING.md](docs/RELEASING.md) says how.
