// Keeps the files agents read up to date: MAKEROOM.md once, and for each design a check report and pictures
// in checks/, rewritten a moment after the design changes.

import { buildScene, parseMakeRoom, runChecks } from '@makeroom/engine'
import { canvasToBlob, planCanvas, render3d } from '../editor/screenshot'
import { registry } from '../registry'
import { checksText, guideText } from './guide'
import type { FolderStore } from './store'

const CHECKS = 'checks'

/** A short fingerprint of a design's text, so a report says which version it describes. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

export class Feedback {
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private store: FolderStore,
    /** The design open in the editor, which keeps its own thumbnail. */
    private current: () => string | null,
  ) {}

  /** Write the guide if the folder doesn't have this version of it. */
  async guide(): Promise<void> {
    const text = guideText(registry)
    try {
      if ((await this.store.readNote(null, 'MAKEROOM.md')) !== text)
        await this.store.writeNote(null, 'MAKEROOM.md', text)
      // The guide was SHAPE.md when the app was called Shape. Take away the copy the app wrote.
      const old = await this.store.readNote(null, 'SHAPE.md')
      if (old && /^<!-- (Shape|Make Room) guide v/.test(old)) await this.store.removeNote(null, 'SHAPE.md')
    } catch {}
  }

  schedule(name: string): void {
    clearTimeout(this.timers.get(name))
    this.timers.set(
      name,
      setTimeout(() => {
        this.timers.delete(name)
        this.queue = this.queue.then(() => this.report(name)).catch(() => {})
      }, 600),
    )
  }

  async forget(name: string): Promise<void> {
    clearTimeout(this.timers.get(name))
    for (const file of [`${name}.md`, `${name}.png`, `${name} plan.png`])
      await this.store.removeNote(CHECKS, file).catch(() => {})
  }

  private async report(name: string): Promise<void> {
    let text: string
    try {
      text = await this.store.read(name)
    } catch {
      return
    }
    const stamp = `<!-- design ${fingerprint(text)} -->\n`
    const had = await this.store.readNote(CHECKS, `${name}.md`)
    if (had?.startsWith(stamp)) return
    try {
      const scene = buildScene(parseMakeRoom(text), registry)
      const problems = runChecks(scene)
      const drawn = scene.solids.length > 0
      if (drawn) {
        const view = await render3d(scene, 1200, 800, { angle: 'iso', cut: 'front', roomNames: true })
        await this.store.writeNote(CHECKS, `${name}.png`, await canvasToBlob(view))
        const plan = await planCanvas(scene, problems, 1200, 800, { roomNames: true })
        await this.store.writeNote(CHECKS, `${name} plan.png`, await canvasToBlob(plan))
        if (this.current() !== name) {
          const thumb = await render3d(scene, 640, 480, { angle: 'iso', cut: 'front', roomNames: false })
          await this.store.writeThumb(name, await canvasToBlob(thumb))
        }
      }
      // The report goes last, so when an agent sees it the pictures are already there.
      await this.store.writeNote(CHECKS, `${name}.md`, stamp + checksText(name, { scene, problems }, drawn))
    } catch (e) {
      await this.store.writeNote(
        CHECKS,
        `${name}.md`,
        stamp + checksText(name, { error: (e as Error).message }, false),
      )
    }
  }
}
