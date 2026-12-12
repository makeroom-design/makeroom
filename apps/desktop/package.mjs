// Makes Make Room.app, a .dmg and a .zip for Apple chip Macs.
//
// With a "Developer ID Application" certificate in Keychain the app is signed, and with notary
// credentials stored there too it is notarized, so it opens on any Mac without a warning. Without the
// certificate the build still works: the app is signed only for this Mac, as before.
//
// Nothing secret lives in this repo. On a Mac, the certificate and the notary password stay in Keychain:
//   xcrun notarytool store-credentials makeroom-notary --apple-id <you> --team-id <TEAMID>
// On GitHub, the release workflow hands over a notary key as APPLE_API_KEY, APPLE_API_KEY_ID and
// APPLE_API_ISSUER, and sets REQUIRE_SIGNING=1 so a build that is not signed and notarized stops here
// and is never published.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { Arch, build, Platform } from 'electron-builder'

const PROFILE = process.env.APPLE_KEYCHAIN_PROFILE || 'makeroom-notary'

function quiet(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

const identities = quiet('security', ['find-identity', '-v', '-p', 'codesigning']) ?? ''
const signer = /"(Developer ID Application: [^"]+)"/.exec(identities)?.[1]
const apiKey = !!(process.env.APPLE_API_KEY && process.env.APPLE_API_KEY_ID && process.env.APPLE_API_ISSUER)
// Asking Apple for this profile's history is the cheapest way to learn the stored credentials work.
const notary = signer
  ? apiKey || quiet('xcrun', ['notarytool', 'history', '--keychain-profile', PROFILE]) !== null
  : false
if (process.env.REQUIRE_SIGNING === '1' && !(signer && notary)) {
  console.error(
    signer
      ? 'This build must be notarized, and no working notary credentials were found. Stopping.'
      : 'This build must be signed, and no Developer ID Application certificate was found. Stopping.',
  )
  process.exit(1)
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const base = pkg.build
// Where releases go: the GitHub repository named under "updates" in package.json. With it set, the build
// also writes latest-mac.yml: the small file a running Make Room reads to learn there is a newer version.
// Attach it to the GitHub release with the .zip, its .blockmap and the .dmg.
const home = pkg.updates?.owner && pkg.updates?.repo ? pkg.updates : null
// What changed in this version, shown on the update card: a few lines in release-notes.md, one per line.
const notesFile = new URL('./release-notes.md', import.meta.url)
const releaseNotes = existsSync(notesFile) ? readFileSync(notesFile, 'utf8').trim() : ''
const mac = signer
  ? {
      ...base.mac,
      identity: signer.replace('Developer ID Application: ', ''),
      hardenedRuntime: true,
      gatekeeperAssess: false,
      entitlements: 'build/entitlements.mac.plist',
      entitlementsInherit: 'build/entitlements.mac.plist',
      notarize: notary,
    }
  : { ...base.mac, identity: '-', hardenedRuntime: false, notarize: false }

// The notary key from the environment is picked up as it is. Otherwise the Keychain profile is named.
if (notary && !apiKey) process.env.APPLE_KEYCHAIN_PROFILE = PROFILE
console.log(
  signer
    ? `Signing as ${signer}. ${notary ? 'Apple will notarize it.' : `Not notarizing: no notary key in the environment and no working "${PROFILE}" credentials in Keychain.`}`
    : 'No Developer ID certificate in Keychain. Building unsigned: other Macs will warn before opening it.',
)

await build({
  targets: Platform.MAC.createTarget(['dmg', 'zip'], Arch.arm64),
  publish: 'never',
  config: {
    ...base,
    mac,
    publish: home ? [{ provider: 'github', owner: home.owner, repo: home.repo }] : null,
    ...(releaseNotes ? { releaseInfo: { releaseNotes } } : {}),
  },
})
