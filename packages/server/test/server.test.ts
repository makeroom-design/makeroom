import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import WebSocket from 'ws'
import { type MakeRoomServer, startMakeRoom } from '../src/index.ts'

let dir: string
let server: MakeRoomServer

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'makeroom-test-'))
  server = await startMakeRoom({ dir, port: 0 })
})
afterEach(async () => {
  await server.close()
  await rm(dir, { recursive: true, force: true })
})

const api = async (path: string, init?: RequestInit) => {
  const res = await fetch(`${server.url}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  })
  return { status: res.status, body: await res.json() }
}

function connect(file: string | null): Promise<{ ws: WebSocket; next: (t: string) => Promise<any> }> {
  const ws = new WebSocket(`${server.url.replace('http', 'ws')}/ws`)
  const queue: any[] = []
  const waiters: ((m: any) => void)[] = []
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString())
    queue.push(m)
    for (const w of waiters.splice(0)) w(m)
  })
  const next = (t: string) =>
    new Promise<any>((ok) => {
      const check = () => {
        const i = queue.findIndex((m) => m.t === t)
        if (i >= 0) return ok(queue.splice(i, 1)[0])
        waiters.push(check)
      }
      check()
    })
  return new Promise((ok) =>
    ws.on('open', () => (ws.send(JSON.stringify({ t: 'open', file })), ok({ ws, next }))),
  )
}

describe('files', () => {
  test('create, list, rename, duplicate, trash', async () => {
    const created = await api('/api/files', {
      method: 'POST',
      body: JSON.stringify({ name: 'Flat', template: 'empty-room' }),
    })
    expect(created).toEqual({ status: 201, body: { name: 'Flat' } })
    const again = await api('/api/files', { method: 'POST', body: JSON.stringify({ name: 'Flat' }) })
    expect(again.body.name).toBe('Flat 2')
    expect((await api('/api/files')).body.map((f: any) => f.name).sort()).toEqual(['Flat', 'Flat 2'])
    expect(
      (await api('/api/files/Flat/rename', { method: 'POST', body: JSON.stringify({ to: 'Home' }) })).body
        .name,
    ).toBe('Home')
    expect((await api('/api/files/Home/duplicate', { method: 'POST' })).body.name).toBe('Home copy')
    await api('/api/files/Flat%202', { method: 'DELETE' })
    expect((await api('/api/files')).body.map((f: any) => f.name).sort()).toEqual(['Home', 'Home copy'])
    const file = await api('/api/files/Home')
    expect(file.body.doc.root.children.length).toBe(5)
    expect((await api('/api/files/nope')).status).toBe(404)
    expect((await api('/api/files', { method: 'POST', body: JSON.stringify({ name: '../x' }) })).status).toBe(
      400,
    )
    expect(
      (await api('/api/files', { method: 'POST', body: JSON.stringify({ name: 'a/b' }) })).body.name,
    ).toBe('a-b')
  })
})

describe('live sync', () => {
  test('edits reach every tab, save to disk, and undo', async () => {
    await api('/api/files', { method: 'POST', body: JSON.stringify({ name: 'A' }) })
    const a = await connect('A')
    const b = await connect('A')
    await a.next('doc')
    await b.next('doc')
    a.ws.send(
      JSON.stringify({
        t: 'ops',
        reqId: 1,
        ops: [{ op: 'create', input: { type: 'box', attrs: { x: '3ft' } } }],
      }),
    )
    const ack = await a.next('ack')
    expect(ack.created).toEqual([['box-1']])
    const seen = await b.next('doc')
    expect(seen.doc.root.children[0]).toMatchObject({ id: 'box-1', attrs: { x: '3ft' } })
    expect(seen.canUndo).toBe(true)
    await server.hub.flush()
    expect(await readFile(join(dir, 'A.makeroom'), 'utf8')).toContain(
      '<makeroom-box id="box-1" x="3ft"></makeroom-box>',
    )
    a.ws.send(JSON.stringify({ t: 'undo' }))
    expect((await b.next('doc')).doc.root.children).toEqual([])
    a.ws.close()
    b.ws.close()
  })

  test('takes edits made to the file on disk', async () => {
    await api('/api/files', { method: 'POST', body: JSON.stringify({ name: 'B' }) })
    const a = await connect('B')
    await a.next('doc')
    await writeFile(
      join(dir, 'B.makeroom'),
      '<makeroom-design units="m"><makeroom-box id="x"></makeroom-box></makeroom-design>',
    )
    const msg = await a.next('doc')
    expect(msg.doc.root.attrs.units).toBe('m')
    expect(msg.doc.root.children[0].id).toBe('x')
    a.ws.close()
  })
})

test('duplicates keep the thumbnail', async () => {
  await api('/api/files', { method: 'POST', body: JSON.stringify({ name: 'T' }) })
  await fetch(`${server.url}/api/thumbs/T.png`, { method: 'POST', body: new Uint8Array([137, 80, 78, 71]) })
  await api('/api/files/T/duplicate', { method: 'POST' })
  const files = (await api('/api/files')).body
  expect(files.find((f: any) => f.name === 'T copy').hasThumb).toBe(true)
})

test('pictures, exports and saved templates', async () => {
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
  const up = await fetch(`${server.url}/api/assets?ext=png`, { method: 'POST', body: png }).then((r) =>
    r.json(),
  )
  expect(up.src).toMatch(/^assets\/[0-9a-f]{16}\.png$/)
  const back = await fetch(`${server.url}/api/${up.src}`)
  expect(back.headers.get('content-type')).toBe('image/png')
  expect(new Uint8Array(await back.arrayBuffer())).toEqual(png)
  const ex = await fetch(`${server.url}/api/exports/Flat.csv`, { method: 'POST', body: 'a,b\n' }).then((r) =>
    r.json(),
  )
  expect(await readFile(ex.path, 'utf8')).toBe('a,b\n')
  const t = await api('/api/templates', {
    method: 'POST',
    body: JSON.stringify({
      name: 'My flat',
      markup: '<makeroom-design><makeroom-box id="b"></makeroom-box></makeroom-design>',
    }),
  })
  expect(t.body.id).toBe('mine:My flat')
  const all = (await api('/api/templates')).body
  expect(all[0]).toEqual({
    id: 'blank',
    label: 'Blank',
    note: 'An empty canvas',
    group: 'start',
    thumb: false,
  })
  expect(all.at(-1)).toEqual({
    id: 'mine:My flat',
    label: 'My flat',
    note: 'Your template',
    group: 'mine',
    thumb: false,
  })
  const pic = await fetch(`${server.url}/api/templates/studio.png`)
  expect(pic.headers.get('content-type')).toBe('image/png')
  expect((await fetch(`${server.url}/api/templates/blank.png`)).status).toBe(404)
  const made = await api('/api/files', { method: 'POST', body: JSON.stringify({ template: 'mine:My flat' }) })
  expect(made.body.name).toBe('My flat')
})

test('a missing designs folder is said in plain words', async () => {
  const d = await mkdtemp(join(tmpdir(), 'makeroom-gone-'))
  const s = await startMakeRoom({ dir: d, port: 0 })
  await rm(d, { recursive: true, force: true })
  const res = await fetch(`${s.url}/api/files`)
  expect((await res.json()).error).toMatch(/^The designs folder is missing: .*makeroom-gone-/)
  await s.close()
})

test('an empty folder gets samples once', async () => {
  const d = await mkdtemp(join(tmpdir(), 'makeroom-seed-'))
  const s = await startMakeRoom({ dir: d, port: 0, samples: true })
  const names = (await (await fetch(`${s.url}/api/files`)).json()).map((f: any) => f.name).sort()
  expect(names).toEqual(['2BHK apartment', 'Bookshelf'])
  await s.close()
  await rm(d, { recursive: true, force: true })
})

describe('requests from web pages', () => {
  const raw = (path: string, headers: Record<string, string>, method = 'POST') =>
    fetch(`${server.url}${path}`, { method, headers, body: method === 'POST' ? '{}' : undefined })

  test('another site cannot change or read designs', async () => {
    expect((await raw('/api/files', { origin: 'https://evil.example' })).status).toBe(403)
    expect((await raw('/api/files', { origin: 'http://localhost:3000' })).status).toBe(403)
    expect((await raw('/api/files', { 'sec-fetch-site': 'cross-site' }, 'GET')).status).toBe(403)
    expect((await raw('/mcp', { origin: 'https://evil.example' })).status).toBe(403)
    expect((await api('/api/files')).body).toEqual([])
  })

  test('Make Room’s own window and local agents get in', async () => {
    expect((await raw('/api/files', { origin: server.url }, 'GET')).status).toBe(200)
    expect((await raw('/api/files', {}, 'GET')).status).toBe(200)
    // Following a link to Make Room from another page just opens it.
    // fetch sets its own sec-fetch-mode, so this one goes out as a plain request.
    const { request } = await import('node:http')
    const status = await new Promise<number>((ok) =>
      request(
        `${server.url}/`,
        { headers: { 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'navigate' } },
        (res) => {
          res.resume()
          ok(res.statusCode ?? 0)
        },
      ).end(),
    )
    expect(status).toBe(200)
  })

  test('another site cannot open the live connection', async () => {
    const ws = new WebSocket(`${server.url.replace('http', 'ws')}/ws`, { origin: 'https://evil.example' })
    await expect(
      new Promise((ok, fail) => {
        ws.on('open', () => fail(new Error('opened')))
        ws.on('error', ok)
      }),
    ).resolves.toBeTruthy()
  })
})

describe('one-click connect', () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'makeroom-home-'))
    process.env.MAKEROOM_HOME = home
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    delete process.env.MAKEROOM_HOME
    await rm(home, { recursive: true, force: true })
  })

  test('knows when Codex already has Make Room', async () => {
    await mkdir(join(home, '.codex'), { recursive: true })
    const config = (url: string) =>
      `model = "x"\n\n[mcp_servers.other]\nurl = "http://example.test/mcp"\n\n[mcp_servers.make-room]\nurl = "${url}"\n\n[tools]\nweb = true\n`
    await writeFile(join(home, '.codex/config.toml'), config('http://localhost:1/mcp'))
    const codex = async () => (await api('/api/connect')).body.agents.find((a: any) => a.id === 'codex')
    expect((await codex()).connected).toBe(false)
    await writeFile(join(home, '.codex/config.toml'), config(`${server.url}/mcp`))
    expect((await codex()).connected).toBe(true)
  })

  test('connects Codex installed through nvm when Node is missing from the app PATH', async () => {
    const bin = join(home, '.nvm/versions/node/v24.0.0/bin')
    await mkdir(bin, { recursive: true })
    await mkdir(join(home, '.codex'))
    await symlink(process.execPath, join(bin, 'node'))
    await writeFile(
      join(bin, 'codex'),
      `#!/usr/bin/env node
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const [group, action, name, flag, url] = process.argv.slice(2)
if (group === 'mcp' && action === 'add' && flag === '--url') {
  writeFileSync(join(process.env.MAKEROOM_HOME, '.codex/config.toml'),
    '[mcp_servers.' + name + ']\\nurl = "' + url + '"\\n')
}
`,
      { mode: 0o755 },
    )
    vi.stubEnv('PATH', home)

    const result = await api('/api/connect', { method: 'POST', body: JSON.stringify({ agent: 'codex' }) })
    expect(result.status, result.body.error).toBe(200)
    expect(result.body.agents.find((a: any) => a.id === 'codex')).toMatchObject({
      installed: true,
      connected: true,
    })
  })

  test('a bare .cursor folder is not Cursor, and an empty settings file is fine to add to', async () => {
    const { mkdir } = await import('node:fs/promises')
    // Other tools make ~/.cursor too. On its own it doesn't mean Cursor is installed.
    await mkdir(join(home, '.cursor', 'skills'), { recursive: true })
    const cursor = async () => (await api('/api/connect')).body.agents.find((a: any) => a.id === 'cursor')
    expect((await cursor()).installed).toBe(false)
    await writeFile(join(home, '.cursor/mcp.json'), '{}')
    expect((await cursor()).installed).toBe(true)
    const after = (await api('/api/connect', { method: 'POST', body: JSON.stringify({ agent: 'cursor' }) }))
      .body
    expect(after.agents.find((a: any) => a.id === 'cursor').connected).toBe(true)
  })

  test('adds Make Room to Cursor and keeps its other servers', async () => {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(home, '.cursor'))
    await writeFile(
      join(home, '.cursor/mcp.json'),
      JSON.stringify({ mcpServers: { other: { url: 'http://x' } } }),
    )
    const before = (await api('/api/connect')).body
    expect(before.agents.find((a: any) => a.id === 'cursor')).toMatchObject({
      installed: true,
      connected: false,
    })
    const after = (await api('/api/connect', { method: 'POST', body: JSON.stringify({ agent: 'cursor' }) }))
      .body
    expect(after.agents.find((a: any) => a.id === 'cursor').connected).toBe(true)
    const saved = JSON.parse(await readFile(join(home, '.cursor/mcp.json'), 'utf8'))
    expect(saved.mcpServers).toEqual({
      other: { url: 'http://x' },
      'make-room': { url: `${server.url}/mcp` },
    })
  })

  test('says so when the agent is not installed', async () => {
    const res = await api('/api/connect', { method: 'POST', body: JSON.stringify({ agent: 'cursor' }) })
    expect(res.status).toBe(400)
    expect(res.body.error).toContain('not installed')
  })
})
