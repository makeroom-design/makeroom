// The six ways to share a finished design. Each makes a file and saves it in the Make Room folder's exports.

import {
  findNode,
  formatArea,
  formatLength,
  type MakeRoomDoc,
  type Problem,
  type Scene,
  serializeMakeRoom,
} from '@makeroom/engine'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { backend } from '../backend'
import { canvasToBlob, planCanvas, render3d, renderWalk } from './screenshot'
import { CUT_HEIGHT, colorOf, geometryFor, M, materialFor } from './three-parts'
import { blockers, startSpot, walkWorld } from './walk'

export type ExportFormat = 'viewer' | 'png' | 'pdf' | 'csv' | 'glb' | 'template'

export interface ExportResult {
  format: ExportFormat
  fileName?: string
  path?: string
  displayPath?: string
  bytes?: number
  template?: string
}

async function save(fileName: string, data: Blob): Promise<ExportResult & { path: string }> {
  const saved = await backend().saveExport(fileName, data)
  const path = `exports/${saved}`
  return { format: 'png', fileName: saved, path, displayPath: path, bytes: data.size }
}

/** World-baked geometry for one solid, with only position and normal so pieces merge cleanly. */
function bake(s: Scene['solids'][number], clipTop?: number): THREE.BufferGeometry | null {
  const g = geometryFor(s, clipTop)
  if (!g) return null
  let geo = g.geo.index ? g.geo.toNonIndexed() : g.geo
  for (const name of Object.keys(geo.attributes))
    if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name)
  const m = new THREE.Matrix4().compose(
    g.pos,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(g.rotX, g.rotY, 0, 'YXZ')),
    new THREE.Vector3(1, 1, 1),
  )
  geo = geo.applyMatrix4(m)
  return geo
}

function mergedMeshes(solids: Scene['solids'], name: string, clipTop?: number): THREE.Mesh[] {
  const byMat = new Map<string, THREE.BufferGeometry[]>()
  for (const s of solids) {
    const g = bake(s, clipTop)
    if (!g) continue
    if (!byMat.has(s.material)) byMat.set(s.material, [])
    byMat.get(s.material)!.push(g)
  }
  const out: THREE.Mesh[] = []
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos)
    if (!merged) continue
    const src = materialFor(mat)
    const material = new THREE.MeshStandardMaterial({
      color: colorOf(mat),
      roughness: src.roughness,
      metalness: src.metalness,
      transparent: src.transparent,
      opacity: src.opacity,
      name: mat,
    })
    const mesh = new THREE.Mesh(merged, material)
    mesh.name = name
    out.push(mesh)
  }
  return out
}

/**
 * The design as a three.js scene: furniture merged by material, and each wall twice (full and cut low)
 * so a viewer can show it like a dollhouse from any side.
 */
export function exportScene(scene: Scene, withLowWalls: boolean): THREE.Scene {
  const root = new THREE.Scene()
  root.name = 'Make Room design'
  const rest = scene.solids.filter((s) => !s.wallId)
  for (const m of mergedMeshes(rest, 'parts')) root.add(m)
  const inRoom = (x: number, y: number) =>
    scene.rooms.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d)
  for (const w of scene.walls) {
    const solids = scene.solids.filter((s) => s.wallId === w.id)
    const group = new THREE.Group()
    group.name = `wall-${w.id}`
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1
    const nx = -(w.y2 - w.y1) / len
    const ny = (w.x2 - w.x1) / len
    const mx = (w.x1 + w.x2) / 2
    const my = (w.y1 + w.y2) / 2
    const reach = w.thickness / 2 + 600
    const outA = !inRoom(mx + nx * reach, my + ny * reach)
    const outB = !inRoom(mx - nx * reach, my - ny * reach)
    // Outward direction in three's x/z, or none for inside walls.
    group.userData = { wall: true, out: outA === outB ? null : outA ? [nx, ny] : [-nx, -ny] }
    for (const m of mergedMeshes(solids, 'full')) group.add(m)
    if (withLowWalls) for (const m of mergedMeshes(solids, 'low', CUT_HEIGHT)) group.add(m)
    root.add(group)
  }
  return root
}

export async function glbBytes(scene: Scene, withLowWalls = false): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter()
  return (await exporter.parseAsync(exportScene(scene, withLowWalls), { binary: true })) as ArrayBuffer
}

function slug(name: string) {
  return name.replace(/[/\\:*?"<>|]/g, '-')
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function partsCsv(scene: Scene, doc: MakeRoomDoc): string {
  const u = scene.units
  const rows: string[][] = [['Room', 'Part', 'Type', 'Width', 'Depth', 'Height', 'Material', 'Id']]
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  for (const id of scene.order) {
    const p = scene.parts.get(id)!
    if (['group', 'reference'].includes(p.category) || !p.footprint || p.hidden) continue
    const room = p.roomId ? (scene.parts.get(p.roomId)?.name ?? '') : p.category === 'room' ? p.name : ''
    const node = findNode(doc, id)
    const material = String(p.settings.material ?? p.settings.floor ?? node?.attrs.material ?? '')
    const wall = scene.walls.find((w) => w.id === id)
    const width = wall
      ? Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1)
      : p.category === 'room'
        ? (p.settings.width as number)
        : p.footprint.w
    const depth = wall ? wall.thickness : p.category === 'room' ? (p.settings.depth as number) : p.footprint.d
    const height = p.category === 'room' ? 0 : p.z1 - p.z0
    rows.push([
      room,
      p.name,
      p.label,
      formatLength(width, u),
      formatLength(depth, u),
      height ? formatLength(height, u) : '',
      material,
      id,
    ])
  }
  return `${rows.map((r) => r.map(esc).join(',')).join('\n')}\n`
}

/** A one-page PDF with the plan as a picture. Small hand-written PDF so no library is needed. */
async function planPdf(scene: Scene, problems: Problem[], title: string): Promise<Blob> {
  const W = 1190 // A3 landscape in points
  const H = 842
  void problems
  const img = await planCanvas(scene, [], 3300, 2240, { roomNames: true, textScale: 2.2, pad: 1.12 })
  const jpeg = new Uint8Array(
    await (await new Promise<Blob>((ok) => img.toBlob((b) => ok(b!), 'image/jpeg', 0.92))).arrayBuffer(),
  )
  const area = scene.rooms.reduce((a, r) => a + r.area, 0)
  const sub = `${formatArea(area, scene.units)}, ${scene.rooms.filter((r) => r.label).length} rooms. Made with Make Room.`
  const pdfText = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '')
  const drawW = W - 80
  const drawH = drawW * (2240 / 3300)
  const content = `q ${drawW} 0 0 ${drawH} 40 ${H - 90 - drawH} cm /Im0 Do Q\nBT /F1 20 Tf 40 ${H - 50} Td (${pdfText(title)}) Tj ET\nBT /F1 10 Tf 40 ${H - 68} Td (${pdfText(sub)}) Tj ET\n`
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (chunk: Uint8Array | string) => {
    const b = typeof chunk === 'string' ? enc.encode(chunk) : chunk
    parts.push(b)
    length += b.length
  }
  const obj = (n: number, body: (string | Uint8Array)[]) => {
    offsets[n] = length
    push(`${n} 0 obj\n`)
    for (const b of body) push(b)
    push('\nendobj\n')
  }
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  obj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'])
  obj(3, [
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> /Font << /F1 6 0 R >> >> /Contents 5 0 R >>`,
  ])
  obj(4, [
    `<< /Type /XObject /Subtype /Image /Width 3300 /Height 2240 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  ])
  obj(5, [`<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream`])
  obj(6, ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'])
  const xref = length
  push(
    `xref\n0 7\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
      .join('')}`,
  )
  push(`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}

async function viewerHtml(scene: Scene, doc: MakeRoomDoc, title: string): Promise<Blob> {
  const [glb, script] = await Promise.all([
    glbBytes(scene, true),
    fetch('/viewer.js').then((r) =>
      r.ok
        ? r.text()
        : Promise.reject(new Error('The viewer is not built. Run pnpm --filter @makeroom/web build:viewer.')),
    ),
  ])
  const data = {
    name: title,
    units: scene.units,
    rooms: scene.rooms
      .filter((r) => r.label)
      .map((r) => ({
        name: r.name,
        x: (r.x + r.w / 2) * M,
        z: (r.y + r.d / 2) * M,
        size: `${formatLength(r.w, scene.units)} × ${formatLength(r.d, scene.units)}`,
      })),
    // Walking needs more than the 3D model: the light, what's in the way, and where to begin.
    walk: scene.rooms.length
      ? {
          world: walkWorld(scene),
          blockers: blockers(scene),
          start: startSpot(scene, null),
          rooms: scene.rooms.map((r) => ({ name: r.name, x: r.x, y: r.y, w: r.w, d: r.d })),
        }
      : undefined,
    area: formatArea(
      scene.rooms.filter((r) => r.label).reduce((a, r) => a + r.area, 0),
      scene.units,
    ),
  }
  const safe = (s: string) => s.replace(/<\/script/gi, '<\\/script')
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · Make Room</title>
<style>
html,body{margin:0;height:100%;background:#F4F2EC;font-family:Inter,ui-sans-serif,system-ui,-apple-system,sans-serif;color:#23282B;overflow:hidden;-webkit-font-smoothing:antialiased}
#stage{position:fixed;inset:0;touch-action:none}
header{position:fixed;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;pointer-events:none}
header>*{pointer-events:auto}
h1{margin:0;font-size:17px;font-weight:600;letter-spacing:-.01em}
.sub{font-size:12px;color:#586063;margin-top:2px}
.btns{display:flex;gap:6px}
button{font:inherit;font-size:13px;padding:7px 12px;border-radius:9px;border:1px solid #DEDAD0;background:#FBFAF6;color:#23282B;cursor:pointer}
button.on{background:#23282B;color:#FBFAF6;border-color:#23282B}
#labels{position:fixed;inset:0;pointer-events:none;overflow:hidden}
.lbl{position:absolute;left:0;top:0;text-align:center;white-space:nowrap;text-shadow:0 0 3px #FBFAF6,0 0 3px #FBFAF6,0 0 3px #FBFAF6}
.lbl b{display:block;font-size:12.5px}.lbl span{font-size:11px;color:#3F474A}
footer{position:fixed;right:14px;bottom:12px;font-size:12px;color:#586063}
#where{display:inline-block;margin-top:8px;padding:6px 10px;border-radius:9px;border:1px solid #DEDAD0;background:#FBFAF6;font-size:13px;font-weight:600}
#hint{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:11px;border:1px solid #DEDAD0;background:#FBFAF6;font-size:12px;color:#586063;white-space:nowrap}
#hint b{color:#23282B;font-weight:600}#hint i{width:1px;height:12px;background:#DEDAD0}
.walking #labels,.walking #bnames{display:none}
.walking h1,.walking .sub{text-shadow:0 0 4px #FBFAF6,0 0 4px #FBFAF6}
@media(max-width:560px){#hint{font-size:11px;gap:7px;padding:7px 10px;bottom:34px}}
footer a{color:#2F7F73;text-decoration:none;font-weight:500}
</style>
</head>
<body>
<div id="stage"></div>
<div id="labels"></div>
<header><div><h1>${esc(title)}</h1><div class="sub">${esc(data.area)}<span id="sub"> · drag to turn, pinch or scroll to zoom</span></div><div id="where" style="display:none"></div></div><div class="btns"><button id="b3d" class="on">3D</button><button id="btop">Top</button><button id="bwalk">Walk</button><button id="bnames" class="on">Names</button></div></header>
<div id="hint" style="display:none"><b>Tap the floor</b> to walk<i></i><b>Drag</b> to look<i></i><b>Arrow keys</b> to step</div>
<footer>Made with <b>Make Room</b></footer>
<script type="application/json" id="makeroom-data">${safe(JSON.stringify(data))}</script>
<script type="application/octet-stream" id="makeroom-glb">${toBase64(glb)}</script>
<script type="application/x-makeroom" id="makeroom-markup">${safe(serializeMakeRoom(doc))}</script>
<script>${safe(script)}</script>
</body>
</html>
`
  return new Blob([html], { type: 'text/html' })
}

export async function runExport(
  format: ExportFormat,
  opts: {
    name: string
    scene: Scene
    doc: MakeRoomDoc
    problems: Problem[]
    cut: string
    templateName?: string
    /** Where the person stands in the walk view, when the picture should be taken from there. */
    walk?: { x: number; y: number; yaw: number; pitch: number; eye: number }
  },
): Promise<ExportResult> {
  const { name, scene, doc } = opts
  const base = slug(name)
  if (format === 'template') {
    // A picture of it, so the template is recognizable on Home.
    const picture = scene.solids.length
      ? await canvasToBlob(await render3d(scene, 640, 480, { angle: 'iso', cut: 'front', roomNames: false }))
      : undefined
    return {
      format,
      template: await backend().saveTemplate(opts.templateName || name, serializeMakeRoom(doc), picture),
    }
  }
  let blob: Blob
  let fileName: string
  if (format === 'png' && opts.walk) {
    blob = await canvasToBlob(await renderWalk(scene, 2400, 1600, opts.walk))
    fileName = `${base} walk.png`
  } else if (format === 'png') {
    blob = await canvasToBlob(
      await render3d(scene, 2400, 1600, { angle: 'iso', cut: opts.cut, roomNames: true }),
    )
    fileName = `${base}.png`
  } else if (format === 'pdf') {
    blob = await planPdf(scene, opts.problems, name)
    fileName = `${base} plan.pdf`
  } else if (format === 'csv') {
    blob = new Blob([partsCsv(scene, doc)], { type: 'text/csv' })
    fileName = `${base} parts.csv`
  } else if (format === 'glb') {
    blob = new Blob([await glbBytes(scene)], { type: 'model/gltf-binary' })
    fileName = `${base}.glb`
  } else {
    blob = await viewerHtml(scene, doc, name)
    fileName = `${base}.html`
  }
  const saved = await save(fileName, blob)
  return { ...saved, format }
}
