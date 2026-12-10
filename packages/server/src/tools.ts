// What agents can do in Make Room. Every tool takes a file name, takes batches, and answers with ids,
// the values that resulted, and any checks that now fail.

import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import {
  ancestry,
  buildScene,
  type CreateInput,
  cloneDoc,
  createNode,
  describeType,
  findNode,
  findParts,
  formatLength,
  lengthAttr,
  type MakeRoomDoc,
  measure,
  nodeMarkup,
  type Problem,
  parseFragment,
  parseLength,
  parseMakeRoom,
  registryFor,
  runChecks,
  type Scene,
  serializeMakeRoom,
  summarize,
  updateNode,
} from '@makeroom/engine'
import { HubError, type Op, type OpenFile } from './hub.ts'
import { imageSize } from './image-size.ts'
import type { MakeRoomServer } from './server.ts'
import { cleanName, StoreError } from './store.ts'
import { TEMPLATES } from './templates.ts'

export class ToolError extends StoreError {}

export type ToolResult = { json: unknown } | { image: string; json?: unknown }

type Args = Record<string, any>

const MARKUP_LIMIT = 80_000

function problemsFor(scene: Scene, ids?: string[]): Problem[] {
  return runChecks(scene, ids)
}

function brief(p: Problem) {
  return { kind: p.kind, message: p.message, ids: p.ids }
}

function describeNode(scene: Scene, doc: MakeRoomDoc, id: string) {
  const part = scene.parts.get(id)
  if (!part) return { id }
  return summarize(scene, doc, part)
}

function nameOf(scene: Scene, id: string): string {
  return scene.parts.get(id)?.name.toLowerCase() ?? id
}

function joinNames(names: string[]): string {
  const counts = new Map<string, number>()
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1)
  const parts = [...counts].map(([n, c]) =>
    c > 1 ? `${c} ${n}s` : `${/^[aeiou]/i.test(n) ? 'an' : 'a'} ${n}`,
  )
  if (parts.length <= 3) return parts.join(', ').replace(/, ([^,]*)$/, ' and $1')
  return `${names.length} parts`
}

function toCreateInputs(args: Args): CreateInput[] {
  const inputs: CreateInput[] = []
  if (typeof args.markup === 'string' && args.markup.trim()) {
    const convert = (f: ReturnType<typeof parseFragment>[number]): CreateInput => ({
      type: f.type,
      id: f.id,
      attrs: f.attrs,
      children: f.children.map(convert),
    })
    for (const f of parseFragment(args.markup)) inputs.push({ ...convert(f), parent: args.parent ?? null })
  }
  for (const p of (args.parts as Args[] | undefined) ?? []) {
    const conv = (x: Args): CreateInput => ({
      type: String(x.type),
      id: x.id,
      attrs: x.attrs ?? {},
      children: ((x.children as Args[]) ?? []).map(conv),
    })
    inputs.push({ ...conv(p), parent: p.parent ?? args.parent ?? null })
  }
  if (!inputs.length)
    throw new ToolError('Give either markup (one or more <makeroom-…> elements) or a parts list.')
  return inputs
}

export const AGENT_NAMES: Record<string, string> = {
  'claude-code': 'Claude',
  'claude-ai': 'Claude',
  claude: 'Claude',
  cursor: 'Cursor',
  'cursor-vscode': 'Cursor',
  codex: 'Codex',
  'codex-mcp-client': 'Codex',
  windsurf: 'Windsurf',
  cline: 'Cline',
}

export function agentName(raw?: string): string {
  if (!raw) return 'Agent'
  const key = raw.toLowerCase()
  if (AGENT_NAMES[key]) return AGENT_NAMES[key]
  if (key.includes('claude')) return 'Claude'
  if (key.includes('codex')) return 'Codex'
  if (key.includes('cursor')) return 'Cursor'
  return raw.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function createTools(
  core: MakeRoomServer,
  opts: {
    openBrowser?: (url: string) => Promise<void>
    /** Load a page in a window nobody sees, to make pictures and exports (the desktop app). */
    renderIn?: (url: string) => Promise<void>
  } = {},
) {
  const { hub, store } = core

  const file = async (args: Args): Promise<OpenFile> => {
    if (!args.file) throw new ToolError('Every tool needs a file name. Call list_files or create_file first.')
    const name = cleanName(String(args.file))
    if (!store.exists(name))
      throw new ToolError(`No design called "${name}". Call list_files to see them, or create_file.`)
    const f = await hub.open(name)
    // A file that can't be read looks empty in memory. Say so, rather than let an agent build on nothing.
    if (f.error)
      throw new ToolError(
        `"${name}" has a markup error, so Make Room can't read it: ${f.error.replace(/\.$/, '')}. Make Room will not change the file until it reads. Fix the text of ${store.dir}/${name}.makeroom and try again.`,
      )
    return f
  }

  /**
   * Try a change on a copy first, and refuse it if it would leave a part Make Room can't build: an
   * unknown type, a value it can't read, a size below zero, a door outside a wall. An agent that is told
   * "ok" builds on it; an agent that is told what is wrong fixes it.
   */
  const refuseBad = (f: OpenFile, ops: Op[]): void => {
    const known = new Set(hub.scene(f).errors.map((e) => `${e.id}: ${e.message}`))
    const work = cloneDoc(f.doc)
    try {
      for (const op of ops) {
        if (op.op === 'create') createNode(work, op.input)
        else if (op.op === 'update') updateNode(work, op.id, op.attrs, { parent: op.parent, index: op.index })
      }
    } catch {
      // The real change will fail the same way and say why.
      return
    }
    const fresh = buildScene(work, hub.registry)
      .errors.map((e) => `${e.id}: ${e.message}`)
      .filter((e) => !known.has(e))
    if (fresh.length)
      throw new ToolError(
        `Nothing was changed, because Make Room could not build this. ${fresh.join(' ')}${fresh.some((e) => e.includes('list_types')) ? '' : ' Call list_types to see every part and its settings.'}`,
      )
  }

  const showInTab = async (name: string) => {
    const tabs = core.clients().filter((c) => !c.worker)
    if (tabs.some((c) => c.file === name)) return 'already open'
    if (tabs.length) {
      // On Home there is nothing to interrupt, so go straight to the design. A person who is in
      // another design keeps their place, and gets a note they can click instead.
      const busy = tabs.find((c) => c.file)
      if (busy) {
        hub.emitAll({ t: 'offer', file: name })
        return `not shown: the person has "${busy.file}" open. Make Room offered them a link to this design.`
      }
      hub.emitAll({ t: 'navigate', file: name })
      return 'opened in the Make Room tab'
    }
    if (opts.openBrowser) {
      await opts.openBrowser(`${core.url}/d/${encodeURIComponent(name)}`)
      return 'opened in the browser'
    }
    return 'not shown: no Make Room tab is open'
  }

  /** Ask the open Make Room tab to do something, opening the design in a tab first if needed. */
  const askTab = async (name: string, req: Record<string, unknown>, timeout = 30_000): Promise<any> => {
    try {
      return await core.askClient(name, req, timeout)
    } catch (e) {
      if ((e as Error).message !== 'NO_TAB') throw new ToolError((e as Error).message)
    }
    if (opts.renderIn) {
      // Make it out of sight, so a picture never pulls the person's window away from what they're doing.
      await opts.renderIn(`${core.url}/d/${encodeURIComponent(name)}?worker=1`)
    } else {
      const shown = await showInTab(name)
      if (shown.startsWith('not shown'))
        throw new ToolError('Open Make Room in a browser for this. The design is ready for when it opens.')
    }
    const start = Date.now()
    while (!core.clients().some((c) => c.file === name)) {
      if (Date.now() - start > 15_000)
        throw new ToolError('The Make Room tab did not open in time. Try again.')
      await new Promise((r) => setTimeout(r, 400))
    }
    await new Promise((r) => setTimeout(r, 900))
    try {
      return await core.askClient(name, req, timeout)
    } catch (e) {
      throw new ToolError((e as Error).message)
    }
  }

  const apply = async (f: OpenFile, ops: Op[], agent: string, label: string) => {
    try {
      return await hub.apply(f.name, ops, { who: agent, agent: true, label })
    } catch (e) {
      if (e instanceof HubError) throw new ToolError(e.message)
      throw new ToolError((e as Error).message)
    }
  }

  const tools: Record<string, (args: Args, agent: string) => Promise<ToolResult>> = {
    async list_files() {
      const files = await store.list()
      return {
        json: {
          folder: store.dir,
          files: files.map((f) => ({ name: f.name, updated: new Date(f.updatedAt).toISOString() })),
        },
      }
    },

    async create_file(args, agent) {
      // The built-in starting points, and the ones the person saved themselves ("mine:Name").
      const all = [...TEMPLATES, ...(await store.userTemplates())]
      const tpl = args.template ? all.find((t) => t.id === args.template) : undefined
      if (args.template && !tpl)
        throw new ToolError(`No template "${args.template}". Templates: ${all.map((t) => t.id).join(', ')}`)
      let markup =
        tpl?.markup ??
        `<makeroom-design units="${args.units === 'm' ? 'm' : 'ft'}" ceiling="${args.units === 'm' ? '3m' : '10ft'}">\n</makeroom-design>\n`
      if (args.units && tpl) markup = markup.replace(/units="\w+"/, `units="${args.units}"`)
      const name = await store.create(String(args.name || 'Untitled'), markup)
      hub.onFilesChanged?.()
      const f = await hub.open(name)
      hub.log(f, agent, `Created ${name}`)
      const shown = await showInTab(name)
      return {
        json: {
          file: name,
          units: f.doc.root.attrs.units,
          shown,
          next: 'Add rooms and walls with create. Call list_types to see every part.',
        },
      }
    },

    async open_file(args) {
      const f = await file(args)
      const scene = hub.scene(f)
      const shown = await showInTab(f.name)
      const markup = serializeMakeRoom(f.doc)
      const rooms = scene.rooms.map((r) => describeNode(scene, f.doc, r.id))
      return {
        json: {
          file: f.name,
          shown,
          units: f.doc.root.attrs.units ?? 'ft',
          ceiling: f.doc.root.attrs.ceiling ?? '10ft',
          rooms,
          parts: scene.parts.size,
          problems: problemsFor(scene).map(brief),
          markup:
            markup.length > MARKUP_LIMIT
              ? `${markup.slice(0, MARKUP_LIMIT)}\n… (cut short; use find to read the rest)`
              : markup,
        },
      }
    },

    async list_types(args) {
      const f = args.file ? await file(args) : undefined
      const reg = f ? registryFor(f.doc, hub.registry).registry : hub.registry
      const units = (f?.doc.root.attrs.units as 'ft' | 'm') ?? 'ft'
      const group = args.group ? String(args.group).toLowerCase() : undefined
      const types = [...reg.types.values()]
        .filter((t) => t.type !== 'design')
        .filter((t) => !group || t.group.toLowerCase() === group)
        .map((t) => describeType(t, reg, units))
      const materials = [...reg.materials.values()].map((m) => ({
        name: m.name,
        label: m.label,
        finish: m.finish,
      }))
      return { json: { types, materials, note: 'Any material setting also takes a hex color like #A98B67.' } }
    },

    async define_type(args, agent) {
      const f = await file(args)
      if (typeof args.markup !== 'string')
        throw new ToolError('Give the recipe as markup: <makeroom-type name="…">…</makeroom-type>')
      const parsed = parseMakeRoom(
        `<makeroom-design units="${f.doc.root.attrs.units ?? 'ft'}">${args.markup}</makeroom-design>`,
      )
      if (!parsed.types.length) throw new ToolError('No <makeroom-type> found in the markup')
      for (const def of parsed.types) {
        if (hub.registry.get(def.name))
          throw new ToolError(`"${def.name}" is a built-in part. Pick another name.`)
      }
      // Try it before saving: build one of each with default settings.
      const trial = structuredClone(f.doc)
      trial.types = [
        ...trial.types.filter((t) => !parsed.types.some((p) => p.name === t.name)),
        ...parsed.types,
      ]
      trial.root.children = parsed.types.map((t, i) => ({
        id: `__try${i}`,
        type: t.name,
        attrs: {},
        children: [],
      }))
      const scene = buildScene(trial, hub.registry)
      const errors = scene.errors.filter((e) => e.id.startsWith('__try'))
      if (errors.length) throw new ToolError(errors.map((e) => e.message).join('\n'))
      const next = structuredClone(f.doc)
      next.types = trial.types
      await apply(
        f,
        [{ op: 'replace', doc: next }],
        agent,
        `Defined ${parsed.types.map((t) => t.attrs.label ?? t.name).join(', ')}`,
      )
      return {
        json: {
          defined: parsed.types.map((t) => {
            const p = scene.parts.get(`__try${parsed.types.indexOf(t)}`)
            return {
              type: t.name,
              tag: `makeroom-${t.name}`,
              size: p ? summarize(scene, trial, p).size : undefined,
            }
          }),
        },
      }
    },

    async create(args, agent) {
      const f = await file(args)
      const inputs = toCreateInputs(args)
      refuseBad(
        f,
        inputs.map((input) => ({ op: 'create', input })),
      )
      const { created } = await apply(
        f,
        inputs.map((input) => ({ op: 'create', input })),
        agent,
        '',
      )
      const scene = hub.scene(f)
      const ids = created.flat()
      const roots = created.map((c) => c[0])
      const room = scene.parts.get(roots[0])?.roomId
      const where = room ? ` to ${scene.parts.get(room)?.name}` : ''
      hub.log(f, agent, `Added ${joinNames(roots.map((id) => nameOf(scene, id)))}${where}`)
      return {
        json: {
          created: roots.map((id) => describeNode(scene, f.doc, id)),
          ids,
          problems: problemsFor(scene, ids).map(brief),
        },
      }
    },

    async update(args, agent) {
      const f = await file(args)
      const changes = (args.changes as Args[] | undefined) ?? []
      if (!changes.length)
        throw new ToolError(
          'Give changes: [{ id, set: { attribute: value } }]. Use null to remove an attribute.',
        )
      const ops: Op[] = changes.map((c) => {
        if (!c.id) throw new ToolError('Each change needs an id')
        if (c.set === undefined && c.parent === undefined)
          throw new ToolError(
            `The change for "${c.id}" has nothing in it. Put settings under set, like { "id": "${c.id}", "set": { "width": "6ft" } }.`,
          )
        return { op: 'update', id: String(c.id), attrs: c.set ?? {}, parent: c.parent, index: c.index }
      })
      refuseBad(f, ops)
      await apply(f, ops, agent, '')
      const scene = hub.scene(f)
      const ids = changes.map((c) => String(c.id))
      const first = changes[0]
      const keys = Object.keys(first.set ?? {})
      const label =
        changes.length === 1 && keys.length === 1
          ? `Changed ${nameOf(scene, first.id)} ${keys[0]} to ${first.set[keys[0]] ?? 'default'}`
          : changes.length === 1
            ? `Changed ${nameOf(scene, first.id)}`
            : `Changed ${changes.length} parts`
      hub.log(f, agent, label)
      return {
        json: {
          updated: ids.map((id) => describeNode(scene, f.doc, id)),
          problems: problemsFor(scene, ids).map(brief),
        },
      }
    },

    async delete(args, agent) {
      const f = await file(args)
      const ids = ((args.ids as string[]) ?? []).map(String)
      if (!ids.length) throw new ToolError('Give ids to delete')
      const before = hub.scene(f)
      const names = ids.map((id) => nameOf(before, id))
      for (const id of ids) if (!findNode(f.doc, id)) throw new ToolError(`No part with id "${id}"`)
      // Deleting a part takes everything inside it, so a part named along with its container is already covered.
      const picked = new Set(ids)
      const tops = ids.filter((id) => !ancestry(f.doc, id).some((n) => n.id !== id && picked.has(n.id)))
      await apply(
        f,
        tops.map((id) => ({ op: 'delete', id })),
        agent,
        '',
      )
      hub.log(f, agent, `Removed ${joinNames(names)}`)
      return { json: { deleted: ids, problems: problemsFor(hub.scene(f)).map(brief) } }
    },

    async find(args) {
      const f = await file(args)
      const scene = hub.scene(f)
      const found = findParts(scene, { type: args.type, name: args.name, room: args.room, ids: args.ids })
      const limit = Math.min(Number(args.limit ?? 200), 500)
      return {
        json: {
          count: found.length,
          parts: found.slice(0, limit).map((p) => ({
            ...summarize(scene, f.doc, p),
            ...(args.markup ? { markup: nodeMarkup(findNode(f.doc, p.id)!) } : {}),
          })),
        },
      }
    },

    async measure(args) {
      const f = await file(args)
      const scene = hub.scene(f)
      try {
        return { json: measure(scene, String(args.a), args.b ? String(args.b) : undefined) }
      } catch (e) {
        throw new ToolError((e as Error).message)
      }
    },

    async check(args) {
      const f = await file(args)
      const scene = hub.scene(f)
      const problems = problemsFor(scene, args.ids)
      return { json: { ok: problems.length === 0, problems: problems.map(brief) } }
    },

    async screenshot(args) {
      const f = await file(args)
      const view = args.view === 'plan' ? 'plan' : args.view === 'walk' ? 'walk' : '3d'
      const req = {
        t: 'screenshot',
        view,
        angle: args.angle ?? 'iso',
        width: args.width ?? 1200,
        height: args.height ?? 800,
        room: args.room,
        x: args.x,
        y: args.y,
        toward: args.toward,
        eye: args.eye,
      }
      let out: string | { image: string; standing?: unknown }
      try {
        out = await askTab(f.name, req)
      } catch (e) {
        // A room or part that isn't there is the agent's to fix, so say it plainly.
        if (view === 'walk' && !(e instanceof ToolError)) throw new ToolError((e as Error).message)
        throw e
      }
      const data = typeof out === 'string' ? out : out.image
      const scene = hub.scene(f)
      return {
        image: data.replace(/^data:image\/png;base64,/, ''),
        json: {
          view,
          ...(typeof out === 'object' && out.standing ? { standing: out.standing } : {}),
          problems: problemsFor(scene).map(brief),
        },
      }
    },

    async import_plan(args, agent) {
      const f = await file(args)
      let data: Buffer
      let ext: string
      if (typeof args.path === 'string' && args.path) {
        ext = extname(args.path).slice(1).toLowerCase()
        if (!['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext))
          throw new ToolError('import_plan takes a PNG, JPEG, WebP or GIF picture')
        try {
          data = await readFile(args.path)
        } catch {
          throw new ToolError(`Can't read ${args.path}`)
        }
      } else if (typeof args.data === 'string' && args.data) {
        data = Buffer.from(args.data.replace(/^data:[^,]*,/, ''), 'base64')
        ext = 'png'
      } else throw new ToolError('Give path (a picture on this computer) or data (base64)')
      const dims = imageSize(data)
      if (!dims) throw new ToolError("That doesn't look like a PNG, JPEG, WebP or GIF picture")
      if (dims.type !== 'png' && ext === 'png') ext = dims.type
      const src = await store.writeAsset(data, ext)
      const units = (f.doc.root.attrs.units as 'ft' | 'm') ?? 'ft'
      const width = args.width ? parseLength(String(args.width), units) : parseLength('40ft')
      const depth = width * (dims.height / dims.width)
      const { created } = await apply(
        f,
        [
          {
            op: 'create',
            input: {
              type: 'image',
              index: 0,
              attrs: {
                name: 'Plan image',
                src,
                x: '0',
                y: '0',
                width: lengthAttr(width, units),
                depth: lengthAttr(depth, units),
                opacity: '0.6',
                locked: 'true',
              },
            },
          },
        ],
        agent,
        'Added a plan picture to trace',
      )
      return {
        json: {
          id: created[0][0],
          src,
          pixels: `${dims.width} × ${dims.height}`,
          covers: `${formatLength(width, units)} × ${formatLength(depth, units)}`,
          next: 'The picture is the bottom layer, top-left corner at 0,0. If you know a real distance on it, update its width so that distance matches, then draw walls over it.',
        },
      }
    },

    async export(args) {
      const f = await file(args)
      const format = String(args.format ?? 'viewer')
      if (!['viewer', 'png', 'pdf', 'csv', 'glb', 'template'].includes(format))
        throw new ToolError('format is one of viewer, png, pdf, csv, glb, template')
      if (format === 'template') {
        await hub.save(f)
        const id = await store.saveTemplate(String(args.template_name || f.name), serializeMakeRoom(f.doc))
        return {
          json: { format, template: `mine:${id}`, note: 'It shows on Home under Start a new design.' },
        }
      }
      await hub.save(f)
      const out = await askTab(f.name, { t: 'export', format }, 60_000)
      return { json: { format, file: out.fileName, path: out.path, size: out.bytes } }
    },

    async undo(args, agent) {
      const f = await file(args)
      const steps = Math.max(1, Math.min(Number(args.steps ?? 1), 50))
      let done = 0
      for (let i = 0; i < steps; i++) if (hub.undo(f.name, { agent })) done++
      if (!done) throw new ToolError('Nothing of yours to undo, or the person changed the design since.')
      hub.log(f, agent, `Undid ${done} change${done === 1 ? '' : 's'}`)
      return { json: { undone: done } }
    },
  }

  return async (name: string, args: Args, agent: string): Promise<ToolResult> => {
    const fn = tools[name]
    if (!fn) throw new ToolError(`No tool "${name}"`)
    hub.connectedAgents.set(agent, Date.now())
    const out = await fn(args ?? {}, agent)
    // Whatever the agent did with a design, it's now on that design.
    const on = typeof args?.file === 'string' ? hub.files.get(args.file) : undefined
    if (on) hub.seen(on, agent)
    return out
  }
}

export type RunTool = ReturnType<typeof createTools>
