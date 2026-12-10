// Small isometric pictures of parts for the library, drawn from the part's own geometry.

import { buildScene, type MakeRoomDoc, type WorldSolid } from '@makeroom/engine'
import { registry } from '../registry'
import { colorOf } from './three-parts'

const cache = new Map<string, string>()
const C30 = Math.cos(Math.PI / 6)

function shade(hex: string, f: number): string {
  const n = hex.replace('#', '')
  const full =
    n.length === 3
      ? n
          .split('')
          .map((c) => c + c)
          .join('')
      : n.slice(0, 6)
  const v = [0, 2, 4].map((i) =>
    Math.max(0, Math.min(255, Math.round(Number.parseInt(full.slice(i, i + 2), 16) * f))),
  )
  return `#${v.map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

function iconDoc(type: string, doc: MakeRoomDoc | null): MakeRoomDoc {
  const t = registry.get(type)
  const types = doc?.types ?? []
  const root = {
    id: 'design',
    type: 'design',
    attrs: { units: 'ft', ceiling: '7ft' },
    children: [] as MakeRoomDoc['root']['children'],
  }
  if (t?.placement === 'in-wall')
    root.children.push({
      id: 'w',
      type: 'wall',
      attrs: { x1: '0', y1: '0', x2: '7ft', y2: '0', height: '7.5ft' },
      children: [
        {
          id: 'p',
          type,
          attrs: {
            offset: '1.5ft',
            width: '4ft',
            height: type === 'window' ? '3.5ft' : '6.5ft',
            sill: '2.5ft',
          },
          children: [],
        },
      ],
    })
  else if (t?.placement === 'wall')
    root.children.push({ id: 'p', type, attrs: { x1: '0', y1: '0', x2: '7ft', y2: '0' }, children: [] })
  else if (type === 'room')
    root.children.push({ id: 'p', type, attrs: { width: '8ft', depth: '6ft' }, children: [] })
  else root.children.push({ id: 'p', type, attrs: {}, children: [] })
  return { root, types }
}

export function partIcon(type: string, doc: MakeRoomDoc | null): string {
  const key = `${type}:${doc?.types.find((t) => t.name === type) ? JSON.stringify(doc.types.find((t) => t.name === type)) : ''}`
  const hit = cache.get(key)
  if (hit) return hit
  let solids: WorldSolid[] = []
  try {
    solids = buildScene(iconDoc(type, doc), registry).solids
  } catch {}
  const polys: { pts: [number, number][]; fill: string; depth: number }[] = []
  const P = (x: number, y: number, z: number): [number, number] => [(x - y) * C30, (x + y) * 0.5 - z]
  for (const s of solids) {
    if (s.kind !== 'box' && s.kind !== 'cylinder') continue
    const box =
      s.kind === 'box'
        ? { x0: s.cx - s.w / 2, y0: s.cy - s.d / 2, w: s.w, d: s.d }
        : { x0: s.cx - s.r, y0: s.cy - s.r, w: s.r * 2, d: s.r * 2 }
    const { x0, y0, w, d } = box
    const z0 = s.z
    const z1 = s.z + s.h
    const c = colorOf(s.material)
    const depth = x0 + w + y0 + d + z0 * 0.001
    polys.push({
      pts: [P(x0 + w, y0, z1), P(x0 + w, y0 + d, z1), P(x0 + w, y0 + d, z0), P(x0 + w, y0, z0)],
      fill: shade(c, 0.8),
      depth,
    })
    polys.push({
      pts: [P(x0, y0 + d, z1), P(x0 + w, y0 + d, z1), P(x0 + w, y0 + d, z0), P(x0, y0 + d, z0)],
      fill: shade(c, 0.9),
      depth,
    })
    polys.push({
      pts: [P(x0, y0, z1), P(x0 + w, y0, z1), P(x0 + w, y0 + d, z1), P(x0, y0 + d, z1)],
      fill: c,
      depth: depth + 0.0001,
    })
  }
  if (!polys.length) {
    const empty = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/%3E'
    cache.set(key, empty)
    return empty
  }
  polys.sort((a, b) => a.depth - b.depth)
  const all = polys.flatMap((p) => p.pts)
  const minX = Math.min(...all.map((p) => p[0]))
  const maxX = Math.max(...all.map((p) => p[0]))
  const minY = Math.min(...all.map((p) => p[1]))
  const maxY = Math.max(...all.map((p) => p[1]))
  const pad = Math.max(maxX - minX, maxY - minY) * 0.04
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`
  const body = polys
    .map(
      (p) =>
        `<polygon points="${p.pts.map((q) => q.map((n) => n.toFixed(0)).join(',')).join(' ')}" fill="${p.fill}" stroke="${p.fill}" stroke-width="${pad * 0.15}" stroke-linejoin="round"/>`,
    )
    .join('')
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`)}`
  cache.set(key, url)
  return url
}
