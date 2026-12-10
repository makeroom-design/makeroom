// Plan pictures: upload one, place it on the plan, size it from a known distance.

import { findNode, lengthAttr, MM, parseLength, type Vec2 } from '@makeroom/engine'
import { backend } from '../backend'
import type { EditorStore } from './store'

export async function uploadPicture(file: Blob): Promise<{ src: string; aspect: number }> {
  const ext = (file.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg')
  const src = await backend().saveAsset(file, ext)
  const bitmap = await createImageBitmap(file)
  const aspect = bitmap.height / bitmap.width
  bitmap.close()
  return { src, aspect }
}

/** Markup for a plan picture `width` wide (default 40 ft), keeping its proportions. */
export function pictureMarkup(
  src: string,
  aspect: number,
  units: 'ft' | 'm',
  at: Vec2 = [0, 0],
  width = 40 * MM.ft,
): string {
  return `<makeroom-image id="plan-image" name="Plan image" src="${src}" x="${lengthAttr(at[0], units)}" y="${lengthAttr(at[1], units)}" width="${lengthAttr(width, units)}" depth="${lengthAttr(width * aspect, units)}" opacity="0.6" locked="true"></makeroom-image>`
}

export async function addPicture(store: EditorStore, file: File, at: Vec2): Promise<void> {
  try {
    const { src, aspect } = await uploadPicture(file)
    const units = store.state.scene?.units ?? 'ft'
    const width = 40 * MM.ft
    const ids = await store.ops([
      {
        op: 'create',
        input: {
          type: 'image',
          index: 0,
          attrs: {
            name: 'Plan image',
            src,
            x: lengthAttr(at[0] - width / 2, units),
            y: lengthAttr(at[1] - (width * aspect) / 2, units),
            width: lengthAttr(width, units),
            depth: lengthAttr(width * aspect, units),
            opacity: '0.6',
            locked: 'true',
          },
        },
      },
    ])
    if (ids[0]?.[0]) store.set({ selected: ids[0][0], tool: 'scale' })
  } catch (e) {
    store.flash((e as Error).message)
  }
}

/**
 * Resize a picture so the distance between two points on it becomes `real`.
 * Point a stays where it is on the plan.
 */
export function scaleAttrs(
  store: EditorStore,
  id: string,
  a: Vec2,
  b: Vec2,
  real: number,
): Record<string, string> | null {
  const doc = store.state.doc
  const node = doc && findNode(doc, id)
  if (!node) return null
  const units = store.state.scene?.units ?? 'ft'
  const measured = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (measured < 1 || real <= 0) return null
  const f = real / measured
  const len = (k: string) => (node.attrs[k] ? parseLength(node.attrs[k], units) : 0)
  const x = len('x')
  const y = len('y')
  return {
    x: lengthAttr(a[0] - (a[0] - x) * f, units),
    y: lengthAttr(a[1] - (a[1] - y) * f, units),
    width: lengthAttr(len('width') * f, units),
    depth: lengthAttr(len('depth') * f, units),
  }
}
