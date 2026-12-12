// The shell: one Make Room at a time, the core in its own process, and a window showing the editor.

import { execFile } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  Menu,
  type MenuItemConstructorOptions,
  nativeImage,
  shell,
  Tray,
  type UtilityProcess,
  utilityProcess,
} from 'electron'
import { startUpdates, type Updates } from './updates'

const here = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.MAKEROOM_PORT ?? 4646)
const ORIGIN = `http://localhost:${PORT}`

// In the packaged app the editor and templates sit in the app's resources; from source they're in the repo.
const repo = resolve(here, '../../..')
const WEB_DIST = app.isPackaged ? join(process.resourcesPath, 'web') : join(repo, 'apps/web/dist')
const TEMPLATES = app.isPackaged
  ? join(process.resourcesPath, 'templates')
  : join(repo, 'packages/server/templates')

let core: UtilityProcess | null = null
let win: BrowserWindow | null = null
let worker: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
/** The core is being stopped on purpose (a folder change), so its exit isn't a crash. */
let swapping = false
/** This copy started the core. False when it found one already running at the address. */
let ownCore = false
let restarts = 0
/** Designs opened from Finder before Make Room was ready. */
const waiting: string[] = []
let started = false
/** News about updates for the window, and a way to look for a newer Make Room when this copy can. */
let updates: Updates | null = null

app.setName('Make Room')
// A separate profile lets a test copy run next to the person's own Make Room.
if (process.env.MAKEROOM_PROFILE) app.setPath('userData', process.env.MAKEROOM_PROFILE)
/** The About window. It names where the source code is once that is known. */
function setAbout(source?: string): void {
  app.setAboutPanelOptions({
    applicationName: 'Make Room',
    applicationVersion: app.getVersion(),
    version: '',
    credits: `Free and open source, under the GNU General Public License, version 3 or later.${
      source ? `\n${source.replace(/^https?:\/\//, '')}` : ''
    }`,
    copyright: `Copyright © ${new Date().getFullYear()} Syed Fazle Rahman`,
  })
}
setAbout()

// Where designs are kept. The person can change it from the File menu; the choice is remembered.
const settingsFile = () => join(app.getPath('userData'), 'settings.json')
function readSettings(): { dir?: string; stayPut?: boolean; skipVersion?: string; lastVersion?: string } {
  try {
    return JSON.parse(readFileSync(settingsFile(), 'utf8'))
  } catch {
    return {}
  }
}
const defaultDir = () => join(app.getPath('documents'), 'Make Room')
// The app was called Shape before. Its designs folder moves to the new name once.
function carryOver(from: string, to: string): void {
  try {
    if (existsSync(from) && !existsSync(to)) renameSync(from, to)
  } catch {}
}
if (!process.env.MAKEROOM_DIR) carryOver(join(app.getPath('documents'), 'Shape'), defaultDir())
const chosenDir = () => process.env.MAKEROOM_DIR ?? readSettings().dir
const designsDir = () => chosenDir() ?? defaultDir()
const tidy = (path: string) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path)

/**
 * A freshly downloaded app runs from Downloads or its disk image. Offer once to put it in Applications,
 * where it is easy to find and an update can replace it. Returns true when the app is moving: it
 * starts again from there by itself.
 */
async function offerApplications(): Promise<boolean> {
  // Only the real, packaged app asks. A copy started for testing stays where it is.
  if (!app.isPackaged || process.platform !== 'darwin' || process.env.MAKEROOM_PROFILE) return false
  if (app.isInApplicationsFolder() || readSettings().stayPut) return false
  // The folder that holds Make Room.app: three levels up from the program inside it.
  const folder = dirname(dirname(dirname(dirname(app.getPath('exe')))))
  const { response, checkboxChecked } = await dialog.showMessageBox({
    type: 'question',
    message: 'Move Make Room to your Applications folder?',
    detail: `It is running from ${tidy(folder)}. In Applications it is easy to find, and it stays put when you clear out Downloads.`,
    buttons: ['Move to Applications', 'Not now'],
    defaultId: 0,
    cancelId: 1,
    checkboxLabel: 'Don’t ask again',
  })
  if (response !== 0) {
    try {
      if (checkboxChecked)
        writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), stayPut: true }, null, 2))
    } catch {}
    return false
  }
  try {
    return app.moveToApplicationsFolder({
      // An older Make Room is already there: replace it, unless it is the one running.
      conflictHandler: (kind) => kind === 'exists',
    })
  } catch (e) {
    dialog.showErrorBox(
      'Make Room could not move itself',
      `${(e as Error).message}\n\nDrag it to Applications in Finder instead.`,
    )
    return false
  }
}

async function coreAnswers(): Promise<boolean> {
  try {
    const res = await fetch(`${ORIGIN}/api/info`, { signal: AbortSignal.timeout(800) })
    return res.ok && (await res.json()).version !== undefined
  } catch {
    return false
  }
}

/** Start the core and wait until it answers. */
function startCore(): Promise<void> {
  return new Promise((ok, fail) => {
    const child = utilityProcess.fork(join(here, 'core.mjs'), [], {
      serviceName: 'Make Room Core',
      env: {
        ...process.env,
        MAKEROOM_DIR: designsDir(),
        // Samples go into Make Room's own folder, never into one the person picked.
        MAKEROOM_SAMPLES: chosenDir() ? '0' : '1',
        MAKEROOM_PORT: String(PORT),
        MAKEROOM_WEB_DIST: WEB_DIST,
        MAKEROOM_TEMPLATES: TEMPLATES,
      },
    })
    core = child
    ownCore = true
    let ready = false
    child.on('message', (msg: { t: string; message?: string; url?: string }) => {
      if (msg.t === 'render' && msg.url) renderHidden(msg.url)
      if (msg.t === 'ready') {
        ready = true
        ok()
      }
      if (msg.t === 'failed') fail(new Error(msg.message))
    })
    child.on('exit', (code) => {
      if (core === child) core = null
      if (quitting || swapping) return
      if (!ready) return fail(new Error(`The core stopped (code ${code})`))
      // It was running and died: bring it back. The window reconnects on its own.
      if (restarts++ < 5) setTimeout(() => void startCore().catch(() => {}), 500)
    })
  })
}

function stopCore(): Promise<void> {
  const child = core
  if (!child) return Promise.resolve()
  return new Promise((ok) => {
    const timer = setTimeout(() => {
      child.kill()
      ok()
    }, 2500)
    child.once('exit', () => {
      clearTimeout(timer)
      ok()
    })
    child.postMessage({ t: 'stop' })
  })
}

/** Bring the window forward, making it if needed. With a path, show that page. */
function openWindow(path?: string): void {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (path) void win.loadURL(`${ORIGIN}${path}`)
    return
  }
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 640,
    backgroundColor: '#F4F2EC',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 18 },
    show: false,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  const view = win
  view.once('ready-to-show', () => view.show())
  view.on('closed', () => {
    if (win === view) win = null
  })
  // The window only ever shows the editor. Anything else opens in the person's browser.
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  view.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin === ORIGIN) return
    e.preventDefault()
    if (/^https?:/.test(url)) void shell.openExternal(url)
  })
  void view.loadURL(path ? `${ORIGIN}${path}` : (process.env.MAKEROOM_EDITOR_URL ?? ORIGIN))
}

/**
 * A window nobody sees. Agents ask for pictures and exports of designs that aren't on screen; the editor
 * draws them here, so the person's own window stays where it is.
 */
function renderHidden(url: string): void {
  if (new URL(url).origin !== ORIGIN) return
  if (!worker) {
    worker = new BrowserWindow({
      width: 1280,
      height: 800,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    })
    const made = worker
    made.on('closed', () => {
      if (worker === made) worker = null
    })
  }
  void worker.loadURL(url)
}

/** Which app is listening on Make Room's port, if the system will say. */
function portHolder(): Promise<string | null> {
  return new Promise((ok) => {
    execFile('lsof', ['-nP', `-iTCP:${PORT}`, '-sTCP:LISTEN', '-Fc'], { timeout: 2000 }, (_e, out) => {
      const name = /^c(.+)$/m.exec(String(out ?? ''))?.[1]
      ok(name ?? null)
    })
  })
}

/** Start the core, or use one that's already running. If the port is taken, say by what and offer to retry. */
async function bringUpCore(): Promise<boolean> {
  for (;;) {
    if (await coreAnswers()) return true
    try {
      await startCore()
      return true
    } catch (e) {
      const holder = await portHolder()
      const taken = holder !== null || /EADDRINUSE/.test((e as Error).message)
      const { response } = await dialog.showMessageBox({
        type: 'error',
        message: taken
          ? `Port ${PORT} is being used by ${holder ?? 'another app'}`
          : 'Make Room could not start',
        detail: taken
          ? `Make Room listens on port ${PORT} so your agents can find it at ${ORIGIN}/mcp. Quit ${holder ?? 'the other app'}, then try again.`
          : (e as Error).message,
        buttons: ['Try Again', 'Quit Make Room'],
        defaultId: 0,
        cancelId: 1,
      })
      if (response === 1) return false
    }
  }
}

/** Open a .makeroom file from Finder. Designs live in one folder, so a file from elsewhere is copied in first. */
async function openDesign(path: string): Promise<void> {
  if (!started) {
    waiting.push(path)
    return
  }
  if (!/\.(?:makeroom|shape)$/i.test(path) || !existsSync(path)) return
  const dir = designsDir()
  let name = basename(path).replace(/\.(?:makeroom|shape)$/i, '')
  const inside = existsSync(dir) && realpathSync(dirname(path)) === realpathSync(dir)
  if (!inside) {
    const { response } = await dialog.showMessageBox({
      type: 'question',
      message: `"${name}" is outside your Make Room folder`,
      detail: `Make Room opens designs from ${tidy(dir)}. Copy this design there to open it. The file at ${tidy(path)} stays as it is.`,
      buttons: ['Copy and Open', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
    })
    if (response === 1) return
    await mkdir(dir, { recursive: true })
    const base = name
    for (let n = 2; existsSync(join(dir, `${name}.makeroom`)); n++) name = `${base} ${n}`
    await copyFile(path, join(dir, `${name}.makeroom`))
  } else if (/\.shape$/i.test(path) && !existsSync(join(dir, `${name}.makeroom`))) {
    // A design from before the app was called Make Room: give it the new ending.
    renameSync(path, join(dir, `${name}.makeroom`))
  }
  openWindow(`/d/${encodeURIComponent(name)}`)
}

/** Keep designs in another folder: restart the core there and show Home again. */
async function changeFolder(): Promise<void> {
  const picked = await dialog.showOpenDialog({
    title: 'Choose where Make Room keeps your designs',
    message: 'Choose the folder Make Room keeps your designs in',
    buttonLabel: 'Use This Folder',
    defaultPath: designsDir(),
    properties: ['openDirectory', 'createDirectory'],
  })
  const dir = picked.filePaths[0]
  if (picked.canceled || !dir || dir === designsDir()) return
  const before = readSettings()
  swapping = true
  await stopCore()
  writeFileSync(settingsFile(), JSON.stringify({ ...before, dir }, null, 2))
  try {
    await startCore()
  } catch (e) {
    // Go back to the folder that worked.
    writeFileSync(settingsFile(), JSON.stringify(before, null, 2))
    await startCore().catch(() => {})
    dialog.showErrorBox('Make Room could not use that folder', `${tidy(dir)}\n\n${(e as Error).message}`)
  }
  swapping = false
  restarts = 0
  buildMenu()
  buildTray()
  worker?.destroy()
  openWindow('/')
}

/** The icon in the menu bar. It stays while Make Room runs, so it's clear agents can still reach it with no window open. */
function buildTray(): void {
  if (process.platform !== 'darwin') return
  if (!tray) {
    const icon = nativeImage.createFromPath(join(here, 'trayTemplate.png'))
    icon.setTemplateImage(true)
    tray = new Tray(icon)
    tray.setToolTip('Make Room is running. Agents can draw in it.')
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Make Room', click: () => openWindow() },
      { type: 'separator' },
      { label: `Agents connect at ${ORIGIN}/mcp`, enabled: false },
      { label: 'Copy Agent Address', click: () => clipboard.writeText(`${ORIGIN}/mcp`) },
      { type: 'separator' },
      { label: `Designs are in ${tidy(designsDir())}`, enabled: false },
      { label: 'Show Designs Folder', click: () => void shell.openPath(designsDir()) },
      { type: 'separator' },
      { label: 'Quit Make Room', click: () => app.quit() },
    ]),
  )
}

/** Open a web page in the person's browser. */
const open = (url: string | undefined) => {
  if (url && /^https:\/\//.test(url)) void shell.openExternal(url)
}

function buildMenu(): void {
  const dev = !app.isPackaged
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Make Room',
      submenu: [
        { role: 'about' },
        // Greyed out in a copy that has no release address to look at.
        { label: 'Check for Updates…', enabled: !!updates?.check, click: () => updates?.check?.() },
        // The list of every release and what changed in it.
        {
          label: 'What’s New',
          visible: !!updates?.changes,
          click: () => updates?.changes && void shell.openExternal(updates.changes),
        },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'Open Make Room', accelerator: 'CmdOrCtrl+Shift+N', click: () => openWindow() },
        { type: 'separator' },
        { label: 'Show Designs Folder', click: () => void shell.openPath(designsDir()) },
        // A core started somewhere else (a dev server) has its own folder, which this app can't move.
        { label: 'Change Designs Folder…', enabled: ownCore, click: () => void changeFolder() },
        { type: 'separator' },
        { role: 'close' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        // Undo and redo belong to the editor: they take back changes to the design, by you or an agent.
        // The keys go straight to it; picking the item from the menu sends the same key.
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          registerAccelerator: false,
          click: () =>
            void win?.webContents.executeJavaScript(
              "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }))",
            ),
        },
        {
          label: 'Redo',
          accelerator: 'Shift+CmdOrCtrl+Z',
          registerAccelerator: false,
          click: () =>
            void win?.webContents.executeJavaScript(
              "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true }))",
            ),
        },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        // Not the built-in Select All, which highlights the window's text. The key goes to the editor,
        // which selects every part; picking the item from the menu sends the same key.
        {
          label: 'Select All',
          accelerator: 'CmdOrCtrl+A',
          registerAccelerator: false,
          click: () =>
            void win?.webContents.executeJavaScript(
              "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true }))",
            ),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        ...(dev ? ([{ role: 'toggleDevTools' }] as MenuItemConstructorOptions[]) : []),
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: updates?.source
        ? [
            { label: 'Make Room on GitHub', click: () => open(updates?.source) },
            { label: 'Report a Problem…', click: () => open(`${updates?.source}/issues/new/choose`) },
            { type: 'separator' },
            {
              label: 'What Make Room Stores and Sends',
              click: () => open(`${updates?.source}/blob/main/docs/PRIVACY.md`),
            },
          ]
        : [],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

if (!app.requestSingleInstanceLock()) {
  // Make Room is already open: that copy comes to the front instead.
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const file = argv.find((a) => /\.(?:makeroom|shape)$/i.test(a))
    if (file) void openDesign(file)
    else openWindow()
  })
  app.on('activate', () => started && openWindow())
  // Double-clicking a .makeroom file in Finder.
  app.on('open-file', (e, path) => {
    e.preventDefault()
    void openDesign(path)
  })
  // On a Mac, closing the window leaves Make Room running, so agents can still reach it.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('before-quit', (e) => {
    if (quitting) return
    quitting = true
    e.preventDefault()
    worker?.destroy()
    void stopCore().then(() => app.quit())
  })

  void app.whenReady().then(async () => {
    buildMenu()
    if (!existsSync(join(WEB_DIST, 'index.html')) && !process.env.MAKEROOM_EDITOR_URL) {
      dialog.showErrorBox(
        'Make Room',
        'The editor is not built yet. Run "pnpm desktop" from the makeroom-app folder.',
      )
      return app.exit(1)
    }
    if (await offerApplications()) return
    // A core may already be running at this address (a dev server): bringUpCore uses it rather than fight
    // over the port.
    if (!(await bringUpCore())) return app.exit(1)
    updates = startUpdates({
      origin: ORIGIN,
      window: () => win,
      show: () => openWindow(),
      skipped: () => readSettings().skipVersion,
      skip: (version) => {
        try {
          writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), skipVersion: version }, null, 2))
        } catch {}
      },
      lastVersion: () => readSettings().lastVersion,
      sawVersion: (version) => {
        try {
          writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), lastVersion: version }, null, 2))
        } catch {}
      },
      beforeRestart: async () => {
        // The same goodbye as quitting: nothing unsaved is left behind.
        quitting = true
        worker?.destroy()
        await stopCore()
      },
    })
    setAbout(updates.source)
    buildMenu()
    buildTray()
    started = true
    if (waiting.length) for (const path of waiting.splice(0)) void openDesign(path)
    else openWindow()
    if (process.env.MAKEROOM_SHOT) void shot(process.env.MAKEROOM_SHOT)
  })
}

/** For checking the app from scripts: save a picture of the window a moment after it opens. */
async function shot(path: string): Promise<void> {
  const { writeFile } = await import('node:fs/promises')
  await new Promise((r) => setTimeout(r, Number(process.env.MAKEROOM_SHOT_DELAY ?? 4000)))
  if (win) await writeFile(path, (await win.webContents.capturePage()).toPNG())
}
