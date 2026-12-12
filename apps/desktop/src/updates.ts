// Updates. Make Room looks at its releases on GitHub for a newer version when it opens and every six
// hours, and tells the window when there is one. It downloads and installs only when the person says so.
// Which repository holds the releases is in package.json, under "updates".
// The first time a newer version opens, the window is told what changed in it.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, type BrowserWindow, ipcMain } from 'electron'
import { autoUpdater, CancellationToken, type UpdateInfo } from 'electron-updater'
import {
  newer,
  notesFrom,
  releasePage,
  type UpdateHome,
  type UpdateState,
  updateHome,
  whyFailed,
  whyUnreachable,
} from './update-text'

const SIX_HOURS = 6 * 60 * 60 * 1000

interface Options {
  /** Only pages from here may ask for anything. */
  origin: string
  window: () => BrowserWindow | null
  /** Bring the window forward, for an answer the person asked for from the menu. */
  show: () => void
  skipped: () => string | undefined
  skip: (version: string) => void
  /** The version that ran here last time, and a way to remember this one. */
  lastVersion: () => string | undefined
  sawVersion: (version: string) => void
  /** Save everything and stop the core, right before the app restarts into the new version. */
  beforeRestart: () => Promise<void>
}

/** Where releases are published, from package.json. */
function home(): UpdateHome | null {
  try {
    return updateHome(JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')).updates)
  } catch {
    return null
  }
}

/** What changed in this version: the first lines of its CHANGELOG.md entry, which ships inside the app. */
function ownNotes(): string[] {
  try {
    return notesFrom(readFileSync(join(app.getAppPath(), 'dist/release-notes.md'), 'utf8'), 5)
  } catch {
    return []
  }
}

export interface Updates {
  /** Look for a newer version right now (the menu item). Null when this copy has nowhere to look. */
  check: (() => void) | null
  /** The page that lists every release and what changed in it. */
  changes?: string
  /** The project's page, where the source code is. */
  source?: string
}

/**
 * Tell the window about updates: what changed when a newer version opens for the first time, and, in a
 * copy that has a release address, when a newer version is out. A build with no release address, or one
 * run from source, never looks.
 */
export function startUpdates(o: Options): Updates {
  // A test feed: a folder served over HTTP with a latest-mac.yml in it.
  const feed = process.env.MAKEROOM_UPDATE_FEED
  const where = home()
  const looks = !!feed || (!!where && app.isPackaged)

  const current = app.getVersion()
  // A first install has no version to compare with, and gets the welcome instead.
  const last = o.lastVersion()
  // After a step back to an older version there is no news either.
  if (!last || (last !== current && !newer(current, last))) o.sawVersion(current)
  let state: UpdateState =
    last && newer(current, last)
      ? {
          s: 'updated',
          current,
          from: last,
          notes: ownNotes(),
          page: where ? releasePage(where, current) : undefined,
        }
      : { s: 'idle', current }
  /** The last version found, to go back to when a download is cancelled or fails. */
  let found: Extract<UpdateState, { s: 'available' }> | null = null
  let token: CancellationToken | null = null
  let asked = false
  /** Bytes of the download that have arrived. */
  let got = 0

  const set = (next: UpdateState) => {
    // Once the news about this version leaves the screen, it has been seen.
    if (state.s === 'updated' && next.s !== 'updated') o.sawVersion(current)
    state = next
    o.window()?.webContents.send('update:state', state)
  }
  /** Show the card, for something the person asked about. */
  const open = () => {
    o.show()
    o.window()?.webContents.send('update:open')
  }

  // Everything that talks to the updater, for a copy that looks.
  const listen = () => {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.logger = null
    if (feed) {
      // A copy run from source has no update settings file of its own, so it gets one.
      const config = join(app.getPath('userData'), 'test-update.yml')
      writeFileSync(config, `provider: generic\nurl: ${feed}\nupdaterCacheDirName: makeroom-test-updater\n`)
      autoUpdater.forceDevUpdateConfig = true
      autoUpdater.updateConfigPath = config
    } else if (where) {
      autoUpdater.setFeedURL({ provider: 'github', owner: where.owner, repo: where.repo })
    }

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      found = {
        s: 'available',
        current,
        version: info.version,
        bytes: info.files.find((f) => f.url.endsWith('.zip'))?.size ?? info.files[0]?.size,
        notes: notesFrom(info.releaseNotes),
        page: where ? releasePage(where, info.version) : undefined,
      }
      // A version the person chose to skip stays quiet, unless they are asking now.
      if (!asked && o.skipped() === info.version) return set({ s: 'idle', current })
      set(found)
    })
    autoUpdater.on('update-not-available', () => {
      if (asked) set({ s: 'latest', current })
      // A check nobody asked for leaves the news about this version on screen.
      else if (state.s !== 'updated') set({ s: 'idle', current })
    })
    autoUpdater.on('download-progress', (p) => {
      got = p.transferred
      if (state.s === 'downloading') set({ ...state, done: p.transferred, total: p.total })
    })
    autoUpdater.on('update-downloaded', (info: UpdateInfo) =>
      set({ s: 'ready', current, version: info.version }),
    )
    // Failures are handled where each step is started. Without a listener the updater would throw.
    autoUpdater.on('error', () => {})
  }
  if (looks) listen()

  async function check(byPerson: boolean): Promise<void> {
    // A download in flight or waiting for a restart is already the answer.
    if (state.s === 'downloading' || state.s === 'ready' || state.s === 'checking') {
      if (byPerson) open()
      return
    }
    asked = byPerson
    if (byPerson) {
      set({ s: 'checking', current })
      open()
    }
    try {
      await autoUpdater.checkForUpdates()
    } catch (e) {
      // A check nobody asked for fails quietly: the next one is six hours away.
      if (byPerson) set({ s: 'unreachable', current, reason: whyUnreachable((e as Error).message) })
      else if (state.s !== 'available' && state.s !== 'updated') set({ s: 'idle', current })
    }
  }

  async function download(): Promise<void> {
    if (!found || state.s === 'downloading' || state.s === 'ready') return
    const mine = new CancellationToken()
    token = mine
    got = 0
    const { version, bytes, page: link } = found
    set({ s: 'downloading', current, version, done: 0, total: bytes ?? 0, page: link })
    try {
      await autoUpdater.downloadUpdate(mine)
    } catch (e) {
      if (mine.cancelled) return
      if (feed) console.error('update download:', e)
      // The way out of a failed download is the newest release's own page.
      set({
        s: 'failed',
        current,
        version,
        reason: whyFailed((e as Error).message, got),
        page: where?.download ?? link,
      })
    } finally {
      if (token === mine) token = null
    }
  }

  const acts: Record<string, (() => void) | undefined> = {
    download: () => void download(),
    cancel: () => {
      token?.cancel()
      token = null
      if (found) set(found)
    },
    restart: () => {
      if (state.s === 'ready') void o.beforeRestart().then(() => autoUpdater.quitAndInstall())
    },
    skip: () => {
      if (found) o.skip(found.version)
      set({ s: 'idle', current })
    },
    // "OK" on an answer the person asked for.
    done: () => {
      if (state.s === 'latest' || state.s === 'unreachable' || state.s === 'updated')
        set({ s: 'idle', current })
    },
    check: () => {
      if (looks) void check(true)
    },
  }
  const fromEditor = (url: string | undefined) => !!url && new URL(url).origin === o.origin
  ipcMain.handle('update:get', (e) => (fromEditor(e.senderFrame?.url) ? state : null))
  ipcMain.on('update:act', (e, name: unknown) => {
    if (fromEditor(e.senderFrame?.url) && typeof name === 'string') acts[name]?.()
  })

  if (!looks) return { check: null, changes: where?.changes, source: where?.source }
  setTimeout(() => void check(false), Number(process.env.MAKEROOM_UPDATE_DELAY ?? 8000))
  setInterval(() => void check(false), SIX_HOURS)
  return { check: () => void check(true), changes: where?.changes, source: where?.source }
}
