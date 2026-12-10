// Speed checks against Make Room's targets, on the 3 bedroom flat template.
//   Open a design made from that template first, named "3 bedroom flat", or pass another design's name.
//   pnpm exec tsx bench/speed.ts        (Make Room must be running, with a tab open for screenshots)

import { readFileSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import WebSocket from 'ws'
import { buildScene, parseMakeRoom, runChecks, serializeMakeRoom } from '../packages/engine/src/index.ts'
import { fullRegistry } from '../packages/packs/src/index.ts'

const BASE = `http://localhost:${process.env.MAKEROOM_PORT ?? 4646}`
const FILE = process.argv[2] ?? '3 bedroom flat'
const ms = (n: number) => `${n.toFixed(1)} ms`
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const results: [string, number, number][] = []
const report = (name: string, value: number, target: number) => {
  results.push([name, value, target])
  console.log(
    `${value <= target ? 'ok  ' : 'SLOW'} ${name.padEnd(46)} ${ms(value).padStart(10)}   target ${ms(target)}`,
  )
}

// 1. The engine: what every tab runs on each change.
const text = readFileSync(new URL('../packages/server/templates/3bhk.makeroom', import.meta.url), 'utf8')
const reg = fullRegistry()
const times = { parse: [] as number[], build: [] as number[], checks: [] as number[], write: [] as number[] }
for (let i = 0; i < 30; i++) {
  let t = performance.now()
  const doc = parseMakeRoom(text)
  times.parse.push(performance.now() - t)
  t = performance.now()
  const scene = buildScene(doc, reg)
  times.build.push(performance.now() - t)
  t = performance.now()
  runChecks(scene)
  times.checks.push(performance.now() - t)
  t = performance.now()
  serializeMakeRoom(doc)
  times.write.push(performance.now() - t)
}
const doc = parseMakeRoom(text)
const scene = buildScene(doc, reg)
console.log(
  `3 bedroom flat: ${scene.parts.size} parts, ${scene.walls.length} walls, ${scene.solids.length} solids\n`,
)
report('engine: rebuild scene after a change', median(times.build), 50)
report('engine: run all checks', median(times.checks), 30)
report('engine: read and write the file', median(times.parse) + median(times.write), 30)

// 2. Through the server: open a design and see an edit come back, like a tab does.
const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws`)
await new Promise((ok) => ws.on('open', ok))
const waitFor = (t: string) =>
  new Promise<any>((ok) => {
    const on = (raw: Buffer) => {
      const m = JSON.parse(raw.toString())
      if (m.t === t) {
        ws.off('message', on)
        ok(m)
      }
    }
    ws.on('message', on)
  })
let t0 = performance.now()
ws.send(JSON.stringify({ t: 'open', file: FILE }))
const first = await waitFor('doc')
report('server: open a design (doc reaches the tab)', performance.now() - t0, 1000)
const target = first.doc.root.children
  .find((n: any) => n.type === 'room')
  .children.find((n: any) => n.type === 'sofa')
const edits: number[] = []
for (let i = 0; i < 20; i++) {
  t0 = performance.now()
  ws.send(
    JSON.stringify({
      t: 'ops',
      reqId: i,
      ops: [{ op: 'update', id: target.id, attrs: { name: `Sofa ${i % 2}` } }],
    }),
  )
  await waitFor('doc')
  edits.push(performance.now() - t0)
}
ws.send(
  JSON.stringify({
    t: 'ops',
    reqId: 99,
    ops: [{ op: 'update', id: target.id, attrs: { name: target.attrs.name ?? null } }],
  }),
)
await waitFor('doc')
ws.close()
report('server: an edit round trip', median(edits), 30)
report(
  'edit shows: round trip + rebuild + checks',
  median(edits) + median(times.build) + median(times.checks),
  100,
)

// 3. Agent tools: a typical call and a screenshot.
const client = new Client({ name: 'speed-check', version: '1' })
await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)))
const calls: number[] = []
for (let i = 0; i < 10; i++) {
  t0 = performance.now()
  await client.callTool({ name: 'find', arguments: { file: FILE, type: 'bed' } })
  calls.push(performance.now() - t0)
}
report('agent: a find call', median(calls), 100)
const shots: number[] = []
for (const view of ['3d', 'plan', '3d']) {
  t0 = performance.now()
  const r = (await client.callTool({
    name: 'screenshot',
    arguments: { file: FILE, view, width: 1200, height: 800 },
  })) as { isError?: boolean; content: { text?: string }[] }
  if (r.isError) {
    console.log(`screenshot skipped: ${r.content[0].text}`)
    break
  }
  shots.push(performance.now() - t0)
}
if (shots.length) report('agent: a screenshot (1200 × 800)', median(shots), 1000)
await client.close()

const slow = results.filter(([, v, t]) => v > t)
console.log(slow.length ? `\n${slow.length} over target` : '\nAll within target')
