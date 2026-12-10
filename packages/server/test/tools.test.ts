import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import WebSocket from 'ws'
import { type MakeRoomServer, startMakeRoom } from '../src/index.ts'

let dir: string
let server: MakeRoomServer
let client: Client

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'makeroom-tools-'))
  server = await startMakeRoom({ dir, port: 0 })
  client = new Client({ name: 'claude-code', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`)))
})
afterEach(async () => {
  await client.close()
  await server.close()
  await rm(dir, { recursive: true, force: true })
})

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = (await client.callTool({ name, arguments: args })) as { content: any[]; isError?: boolean }
  const text = res.content.find((c) => c.type === 'text')?.text
  if (res.isError) throw new Error(text)
  return { json: text ? JSON.parse(text) : undefined, content: res.content }
}

const ROOM = `<makeroom-room id="living" name="Living" x="0" y="0" width="20ft" depth="16ft"></makeroom-room>
<makeroom-wall id="w1" x1="0" y1="0" x2="20ft" y2="0"><makeroom-window id="win" offset="6ft" width="8ft"></makeroom-window></makeroom-wall>
<makeroom-wall id="w2" x1="0" y1="16ft" x2="20ft" y2="16ft"><makeroom-door id="door" offset="2ft" width="3ft" swing="out"></makeroom-door></makeroom-wall>`

describe('agent tools over MCP', () => {
  test('lists all tools with descriptions and the guide', async () => {
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'check',
        'create',
        'create_file',
        'define_type',
        'delete',
        'export',
        'find',
        'import_plan',
        'list_files',
        'list_types',
        'measure',
        'open_file',
        'screenshot',
        'undo',
        'update',
      ].sort(),
    )
    expect(client.getInstructions()).toMatch(/x goes right, y goes down/)
  })

  test('draw a room, check it, change it, measure it, undo', async () => {
    const made = await call('create_file', { name: 'Flat' })
    expect(made.json.file).toBe('Flat')
    const created = await call('create', { file: 'Flat', markup: ROOM })
    expect(created.json.ids).toEqual(['living', 'w1', 'win', 'w2', 'door'])
    expect(created.json.problems).toEqual([])

    const box = await call('create', {
      file: 'Flat',
      parent: 'living',
      parts: [{ type: 'box', id: 'island', attrs: { x: '10ft', y: '8ft', width: '6ft', depth: '3ft' } }],
    })
    expect(box.json.created[0]).toMatchObject({ id: 'island', room: 'Living', at: '10ft, 8ft' })

    const moved = await call('update', { file: 'Flat', changes: [{ id: 'island', set: { y: '15ft' } }] })
    expect(moved.json.problems.map((p: any) => p.kind)).toContain('wall')

    const found = await call('find', { file: 'Flat', room: 'living', type: 'box' })
    expect(found.json.count).toBe(1)
    const m = await call('measure', { file: 'Flat', a: 'living' })
    expect(m.json.area).toBe('320 sq ft')

    await call('undo', { file: 'Flat' })
    const back = await call('find', { file: 'Flat', ids: ['island'] })
    expect(back.json.parts[0].at).toBe('10ft, 8ft')

    await call('delete', { file: 'Flat', ids: ['island'] })
    expect((await call('check', { file: 'Flat' })).json.ok).toBe(true)

    await server.hub.flush()
    const text = await readFile(join(dir, 'Flat.makeroom'), 'utf8')
    expect(text).toContain('<makeroom-window id="win" offset="6ft" width="8ft"></makeroom-window>')

    const opened = await call('open_file', { file: 'Flat' })
    expect(opened.json.rooms[0]).toMatchObject({ id: 'living', size: expect.stringContaining('20 ft') })
    expect(opened.json.markup).toContain('<makeroom-design')
  })

  test('errors explain what to do', async () => {
    await expect(call('open_file', { file: 'Nope' })).rejects.toThrow(/list_files/)
    await call('create_file', { name: 'E' })
    await expect(call('create', { file: 'E' })).rejects.toThrow(/markup/)
    await expect(call('update', { file: 'E', changes: [{ id: 'ghost', set: { x: 1 } }] })).rejects.toThrow(
      /No part with id "ghost"/,
    )
    // What Make Room can't build is refused, and nothing is left behind in the design.
    await expect(
      call('create', { file: 'E', markup: '<makeroom-spaceship></makeroom-spaceship>' }),
    ).rejects.toThrow(/Nothing was changed.*Unknown part type "spaceship"/)
    await call('create', {
      file: 'E',
      markup:
        '<makeroom-room id="r" name="Den" x="0" y="0" width="10ft" depth="10ft"><makeroom-sofa id="s" x="5ft" y="3ft"></makeroom-sofa></makeroom-room>',
    })
    await expect(call('update', { file: 'E', changes: [{ id: 's', set: { x: 'banana' } }] })).rejects.toThrow(
      /Nothing was changed.*banana/,
    )
    await expect(
      call('update', { file: 'E', changes: [{ id: 's', set: { width: '-2ft' } }] }),
    ).rejects.toThrow(/can't be less than 0/)
    await expect(
      call('create', { file: 'E', markup: '<makeroom-door></makeroom-door>', parent: 'r' }),
    ).rejects.toThrow(/goes inside a wall/)
    await expect(call('update', { file: 'E', changes: [{ id: 's' }] })).rejects.toThrow(/under set/)
    expect((await call('find', { file: 'E' })).json.count).toBe(2)
    // A room and a part inside it can be deleted in one go.
    expect((await call('delete', { file: 'E', ids: ['r', 's'] })).json.deleted).toEqual(['r', 's'])
    expect((await call('find', { file: 'E' })).json.count).toBe(0)
  })

  test('a design that can not be read is never written over', async () => {
    const broken =
      '<makeroom-design units="ft">\n<makeroom-room id="a" name="Hall" x="0" y="0" width="10ft" depth="10ft"></makeroom-room>\n<div>oops</div>\n</makeroom-design>\n'
    await writeFile(join(dir, 'Broken.makeroom'), broken)
    await expect(call('open_file', { file: 'Broken' })).rejects.toThrow(
      /markup error.*will not change the file/,
    )
    await expect(call('export', { file: 'Broken', format: 'csv' })).rejects.toThrow(/markup error/)
    await server.hub.flush()
    expect(await readFile(join(dir, 'Broken.makeroom'), 'utf8')).toBe(broken)
    // Markup that never closes is refused, not chewed on forever.
    await call('create_file', { name: 'F' })
    await expect(
      call('create', { file: 'F', markup: '<makeroom-plant></makeroom-plant><!' }),
    ).rejects.toThrow(/never closes/)
  })

  test('define_type makes a reusable recipe part', async () => {
    await call('create_file', { name: 'R' })
    const def = await call('define_type', {
      file: 'R',
      markup: `<makeroom-type name="bunk-bed" label="Bunk bed" group="Bedroom">
        <makeroom-setting name="width" kind="length" default="3ft"></makeroom-setting>
        <makeroom-box repeat="2" x="0" y="0" z="1ft + i * 3ft" w="width" d="6ft 6in" h="8in" material="oak"></makeroom-box>
      </makeroom-type>`,
    })
    expect(def.json.defined[0]).toMatchObject({ type: 'bunk-bed', tag: 'makeroom-bunk-bed' })
    const types = await call('list_types', { file: 'R', group: 'Bedroom' })
    expect(types.json.types.map((t: any) => t.type)).toContain('bunk-bed')
    const c = await call('create', {
      file: 'R',
      markup: '<makeroom-bunk-bed id="b" x="5ft" y="5ft"></makeroom-bunk-bed>',
    })
    expect(c.json.created[0].size).toBe('3 ft × 6 ft 6 in × 3 ft 8 in')
    await expect(
      call('define_type', {
        file: 'R',
        markup: '<makeroom-type name="x"><makeroom-box w="oops"></makeroom-box></makeroom-type>',
      }),
    ).rejects.toThrow(/oops/)
    await expect(
      call('define_type', { file: 'R', markup: '<makeroom-type name="wall"></makeroom-type>' }),
    ).rejects.toThrow(/built-in/)
  })

  test('screenshots come from the open tab', async () => {
    await call('create_file', { name: 'S' })
    const ws = new WebSocket(`${server.url.replace('http', 'ws')}/ws`)
    await new Promise((ok) => ws.on('open', ok))
    ws.send(JSON.stringify({ t: 'open', file: 'S' }))
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString())
      if (m.t === 'screenshot')
        ws.send(JSON.stringify({ t: 'reply', reqId: m.reqId, data: `data:image/png;base64,iVBORw0KGgo=` }))
    })
    await new Promise((r) => setTimeout(r, 100))
    const shot = await call('screenshot', { file: 'S', view: 'plan' })
    expect(shot.content[0]).toEqual({ type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' })
    ws.close()
  })

  test('agent edits show who made them and can be paused or undone as a run', async () => {
    await call('create_file', { name: 'P' })
    await call('create', { file: 'P', markup: '<makeroom-box id="a"></makeroom-box>' })
    await call('create', { file: 'P', markup: '<makeroom-box id="b" x="5ft"></makeroom-box>' })
    const f = server.hub.files.get('P')!
    expect(server.hub.activityView(f).agents[0].name).toBe('Claude')
    expect(f.activity.at(-1)?.text).toBe('Added a box')
    server.hub.setPaused('P', true)
    await expect(call('create', { file: 'P', markup: '<makeroom-box></makeroom-box>' })).rejects.toThrow(
      /paused/,
    )
    server.hub.setPaused('P', false)
    // Stopping one agent leaves the others free to draw.
    server.hub.setPaused('P', true, 'Claude')
    await expect(call('create', { file: 'P', markup: '<makeroom-box></makeroom-box>' })).rejects.toThrow(
      /paused/,
    )
    await server.hub.apply('P', [{ op: 'create', input: { type: 'makeroom-box', attrs: { id: 'c' } } }], {
      who: 'Cursor',
      agent: true,
    })
    const view = server.hub.activityView(f).agents
    expect(view.find((a) => a.name === 'Claude')).toMatchObject({ paused: true, canUndo: true, undoAlso: 1 })
    expect(view.find((a) => a.name === 'Cursor')).toMatchObject({ paused: false, canUndo: true, undoAlso: 0 })
    // Undoing one agent's run leaves the other's work when it came first.
    expect(server.hub.undoRun('P', 'Cursor')).toBe(1)
    expect(f.doc.root.children.map((c) => c.id)).toEqual(['a', 'b'])
    expect(server.hub.undoRun('P', 'Claude')).toBe(2)
    expect(f.doc.root.children).toEqual([])
  })
})

describe('templates', () => {
  test('the apartments are clean designs', async () => {
    for (const template of ['2bhk', '3bhk']) {
      const { json } = await call('create_file', { name: template, template })
      const checked = await call('check', { file: json.file })
      const opened = await call('open_file', { file: json.file })
      expect(opened.json.rooms.length, template).toBeGreaterThan(6)
      if (template === '2bhk') expect(checked.json.problems).toEqual([])
      else expect(checked.json.problems.every((p: any) => p.kind === 'walkway')).toBe(true)
    }
  })
})

describe('plans and exports', () => {
  test('import_plan puts a picture under the design, sized from its pixels', async () => {
    await call('create_file', { name: 'Traced' })
    const png = Buffer.alloc(33)
    png.writeUInt32BE(0x89504e47, 0)
    png.writeUInt32BE(1200, 16)
    png.writeUInt32BE(900, 20)
    const r = await call('import_plan', { file: 'Traced', data: png.toString('base64'), width: '52ft' })
    expect(r.json).toMatchObject({ id: 'image-1', pixels: '1200 × 900', covers: '52 ft × 39 ft' })
    const opened = await call('open_file', { file: 'Traced' })
    expect(opened.json.markup).toContain('<makeroom-image id="image-1" name="Plan image" src="assets/')
    await expect(
      call('import_plan', { file: 'Traced', data: Buffer.from('hello').toString('base64') }),
    ).rejects.toThrow(/doesn't look like/)
  })

  test('export saves a template directly and asks the tab for files', async () => {
    await call('create_file', { name: 'X', template: 'empty-room' })
    const t = await call('export', { file: 'X', format: 'template', template_name: 'Starter' })
    expect(t.json.template).toBe('mine:Starter')
    const ws = new WebSocket(`${server.url.replace('http', 'ws')}/ws`)
    await new Promise((ok) => ws.on('open', ok))
    ws.send(JSON.stringify({ t: 'open', file: 'X' }))
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString())
      if (m.t === 'export')
        ws.send(
          JSON.stringify({
            t: 'reply',
            reqId: m.reqId,
            data: { fileName: `X.${m.format}`, path: '/tmp/X', bytes: 10 },
          }),
        )
    })
    await new Promise((r) => setTimeout(r, 100))
    const e = await call('export', { file: 'X', format: 'csv' })
    expect(e.json).toEqual({ format: 'csv', file: 'X.csv', path: '/tmp/X', size: 10 })
    ws.close()
  })
})
