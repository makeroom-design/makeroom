# Releasing Make Room

A release is made by pushing a version tag. GitHub then checks, builds, signs, notarizes and publishes it. Nobody builds a release by hand.

Only the maintainer can release. The workflow is in `.github/workflows/release.yml`.

## Make a release

1. Set the new version in `apps/desktop/package.json`.
2. In `CHANGELOG.md`, rename `## [Unreleased]` to `## [0.2.0] - 2026-12-31` with the real version and today's date, and add a new empty `## [Unreleased]` above it.
3. Commit both to `main` and push.
4. Tag that commit and push the tag:

   ```bash
   git tag v0.2.0
   ```

   ```bash
   git push origin v0.2.0
   ```

The tag must have the form `v1.2.3`, point at a commit on `main`, and match the version in `apps/desktop/package.json`. `CHANGELOG.md` must have a dated entry for that version. Otherwise the workflow stops before anything is built.

## One changelog, four places

Write each change once, in `CHANGELOG.md`, under `## [Unreleased]` as you make it. That entry becomes:

- the notes on the GitHub release,
- the "What's new" lines on the app's "Update available" card,
- the notice the app shows the first time the new version opens,
- the What's new page on the website.

The app shows the first few lines of the lists, so put the changes people will notice first.

When it finishes, the release has the `.dmg` people download, the `.zip` and `latest-mac.yml` the app updates from, and `SHA256SUMS`.

## What the workflow does

| Job | What it holds | What it does |
| --- | --- | --- |
| check | No secrets | Checks the tag, then runs lint, types and tests |
| build | The signing certificate and the notary key | Builds, signs and notarizes, then checks that macOS accepts the app |
| publish | Permission to write to the repository | Publishes the release. It never sees the Apple credentials |

A build that is not signed and notarized is never published. The build job stops instead.

## One-time setup

### 1. A Developer ID Application certificate

This is the certificate for apps shared outside the App Store. An "Apple Development" certificate will not do.

1. In Xcode, open Settings, Accounts, pick your team, then Manage Certificates.
2. Press +, choose Developer ID Application.
3. Open Keychain Access, find "Developer ID Application: your name", and expand it so the private key shows.
4. Select the certificate and its key, right-click, Export 2 items, and save a `.p12` file. Give it a password you have not used anywhere else.

### 2. A notary key

1. Go to App Store Connect, Users and Access, Integrations, App Store Connect API.
2. Create a team key with the Developer role.
3. Download the `.p8` file. Apple lets you download it once.
4. Note the Key ID and the Issuer ID shown on that page.

### 3. Add them to GitHub

In the repository, open Settings, Environments, and create an environment named `release-signing`. Add these as environment secrets:

| Secret | Value |
| --- | --- |
| `SIGNING_CERT_P12` | The `.p12` file as base64 text |
| `SIGNING_CERT_PASSWORD` | The password you gave the `.p12` |
| `NOTARY_API_KEY_P8` | The `.p8` file as base64 text |
| `NOTARY_KEY_ID` | The Key ID |
| `NOTARY_ISSUER_ID` | The Issuer ID |

To get a file as base64 text on the clipboard:

```bash
base64 -i certificate.p12 | pbcopy
```

Then, on the same environment:

- Under Deployment branches and tags, allow only tags matching `v*`.
- Add yourself as a required reviewer, so every release waits for your approval.

Delete the `.p12` and `.p8` files from your Mac once the secrets are saved, or keep them somewhere safe and offline.

## If a secret leaks

Revoke it at Apple and make a new one: the certificate under Certificates in your developer account, the key under App Store Connect API. Then replace the secret on GitHub. Releases already published stay valid.

## Build on your own Mac

`pnpm package` builds the app into `apps/desktop/release`. With a Developer ID Application certificate and a `makeroom-notary` profile in your Keychain it signs and notarizes. Without them it builds an unsigned app that only opens on your Mac.
