// Starts the real desktop app and checks what a person and an agent would meet: the core answers, the
// window shows Home with the welcome, a .makeroom file opens from the command line, and quitting stops the core.
// Run with: pnpm test:app (it builds the editor and the shell first, and opens a window for a few seconds).

import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, test } from 'vitest'
import WebSocket from 'ws'

const here = dirname(fileURLToPath(import.meta.url))
const app = join(here, '..')
const electron = createRequire(join(app, 'package.json'))('electron') as unknown as string
const PORT = 4790 + Math.floor(Math.random() * 100)
const DEBUG = PORT + 1000
const core = `http://localhost:${PORT}`

let tmp: string
let child: ChildProcess

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function until<T>(
  what: string,
  fn: () => Promise<T | null | undefined | false>,
  ms = 20_000,
): Promise<T> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      const v = await fn()
      if (v) return v
    } catch {}
    await sleep(150)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

function launch(args: string[] = []): ChildProcess {
  return spawn(electron, ['.', `--remote-debugging-port=${DEBUG}`, ...args], {
    cwd: app,
    stdio: 'ignore',
    env: {
      ...process.env,
      MAKEROOM_PORT: String(PORT),
      MAKEROOM_PROFILE: join(tmp, 'profile'),
      MAKEROOM_DIR: join(tmp, 'designs'),
    },
  })
}

/** The window's page, found through Chromium's debugging port. */
async function page(): Promise<{ url: string; webSocketDebuggerUrl: string }> {
  const targets = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()) as any[]
  return targets.find((t) => t.type === 'page' && !t.url.includes('worker=1'))
}

/** Run an expression in the window and return its value. */
async function evaluate(expression: string): Promise<unknown> {
  const ws = new WebSocket((await page()).webSocketDebuggerUrl)
  await new Promise((ok, fail) => ws.once('open', ok).once('error', fail))
  const value = await new Promise((ok) => {
    ws.on('message', (d) => ok(JSON.parse(String(d)).result?.result?.value))
    ws.send(
      JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }),
    )
  })
  ws.close()
  return value
}

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'makeroom-app-'))
  child = launch()
  await until('the core', async () => (await fetch(`${core}/api/info`)).ok)
}, 40_000)

afterAll(async () => {
  child?.kill()
  await sleep(500)
  await rm(tmp, { recursive: true, force: true })
})

test('the core answers and agents can reach it', async () => {
  const info = await (await fetch(`${core}/api/info`)).json()
  expect(info.kind ?? 'app').toBe('app')
  expect(info.mcp.http).toBe(`${core}/mcp`)
  // The same call an agent makes first.
  const res = await fetch(`${core}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } },
    }),
  })
  expect(res.ok).toBe(true)
  expect(await res.text()).toContain('"serverInfo"')
})

test('the window shows Home, with the welcome on first open', async () => {
  const heading = await until('Home', async () =>
    evaluate("document.querySelector('.home-main h1')?.textContent"),
  )
  expect(heading).toBe('Start a new design')
  expect(await evaluate("document.querySelector('.welcome h1')?.textContent")).toBe('Welcome to Make Room')
  expect(await evaluate("document.documentElement.classList.contains('desktop')")).toBe(true)
  await evaluate("document.querySelector('.welcome-go').click()")
  expect(await evaluate("!!document.querySelector('.welcome')")).toBe(false)
  // Blank, From a floor plan, and the 15 templates.
  expect(await evaluate("document.querySelectorAll('.begin').length")).toBe(17)
})

test('a .makeroom file opens in the window that is already running', async () => {
  const file = join(tmp, 'designs', 'Opened.makeroom')
  await writeFile(
    file,
    '<makeroom-design units="ft"><makeroom-room id="r" name="Den" x="0" y="0" width="10ft" depth="10ft"></makeroom-room></makeroom-design>\n',
  )
  // A second launch hands the file to the first and exits.
  const second = launch([file])
  await new Promise((ok) => second.once('exit', ok))
  await until('the design', async () => (await page()).url.endsWith('/d/Opened'))
  await until('the 3D view', async () => evaluate("!!document.querySelector('.viewport canvas')"))
  expect(await evaluate("document.querySelector('.crumb-file')?.textContent")).toBe('Opened.makeroom')
})

test('quitting stops the core', async () => {
  child.kill('SIGTERM')
  await until('the core to stop', async () => {
    try {
      await fetch(`${core}/api/info`, { signal: AbortSignal.timeout(500) })
      return false
    } catch {
      return true
    }
  })
})
