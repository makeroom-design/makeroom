// Makes Make Room.app, a .dmg and a .zip for Apple chip Macs.
//
// With a "Developer ID Application" certificate in Keychain the app is signed, and with notary
// credentials stored there too it is notarized, so it opens on any Mac without a warning. Without the
// certificate the build still works: the app is signed only for this Mac, as before.
//
// Nothing secret lives in this repo. The certificate and the notary password stay in Keychain:
//   xcrun notarytool store-credentials makeroom-notary --apple-id <you> --team-id <TEAMID>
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
// Asking Apple for this profile's history is the cheapest way to learn the stored credentials work.
const notary = signer
  ? quiet('xcrun', ['notarytool', 'history', '--keychain-profile', PROFILE]) !== null
  : false

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const base = pkg.build
// Where releases go: "updates.feed" in package.json, the address of a web folder. With it set, the build
// also writes latest-mac.yml: the small file a running Make Room reads to learn there is a newer version.
// Upload it to that folder with the .zip and its .blockmap. The .dmg is for the website's Download button.
const feed = /^https?:\/\/\S+$/.test(pkg.updates?.feed ?? '') ? pkg.updates.feed.replace(/\/+$/, '') : null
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

if (notary) process.env.APPLE_KEYCHAIN_PROFILE = PROFILE
console.log(
  signer
    ? `Signing as ${signer}. ${notary ? 'Apple will notarize it.' : `Not notarizing: no working "${PROFILE}" credentials in Keychain.`}`
    : 'No Developer ID certificate in Keychain. Building unsigned: other Macs will warn before opening it.',
)

await build({
  targets: Platform.MAC.createTarget(['dmg', 'zip'], Arch.arm64),
  publish: 'never',
  config: {
    ...base,
    mac,
    publish: feed ? [{ provider: 'generic', url: feed }] : null,
    ...(releaseNotes ? { releaseInfo: { releaseNotes } } : {}),
  },
})
