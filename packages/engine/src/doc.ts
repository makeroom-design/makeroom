import type { Units } from './units.ts'

/** One element in a design: <makeroom-wall id="w2" length="12ft">…</makeroom-wall> */
export interface MakeRoomNode {
  id: string
  type: string
  attrs: Record<string, string>
  children: MakeRoomNode[]
}

/** A recipe part an agent or person defined in this file. */
export interface RecipeDef {
  name: string
  attrs: Record<string, string>
  settings: Record<string, string>[]
  shapes: RecipeShape[]
}

export interface RecipeShape {
  kind: string
  attrs: Record<string, string>
  children: RecipeShape[]
}

export interface MakeRoomDoc {
  root: MakeRoomNode
  types: RecipeDef[]
}

export function emptyDoc(units: Units = 'ft'): MakeRoomDoc {
  return {
    root: {
      id: 'design',
      type: 'design',
      attrs: { units, ceiling: units === 'ft' ? '10ft' : '3m' },
      children: [],
    },
    types: [],
  }
}

export function docUnits(doc: MakeRoomDoc): Units {
  return doc.root.attrs.units === 'm' ? 'm' : 'ft'
}

export function* walk(
  node: MakeRoomNode,
  parent: MakeRoomNode | null = null,
): Generator<[MakeRoomNode, MakeRoomNode | null]> {
  yield [node, parent]
  for (const child of node.children) yield* walk(child, node)
}

export function findNode(doc: MakeRoomDoc, id: string): MakeRoomNode | undefined {
  for (const [node] of walk(doc.root)) if (node.id === id) return node
  return undefined
}

export function findParent(doc: MakeRoomDoc, id: string): MakeRoomNode | null | undefined {
  for (const [node, parent] of walk(doc.root)) if (node.id === id) return parent
  return undefined
}

/** Path from the root to the node, root first. */
export function ancestry(doc: MakeRoomDoc, id: string): MakeRoomNode[] {
  const path: MakeRoomNode[] = []
  const visit = (node: MakeRoomNode): boolean => {
    path.push(node)
    if (node.id === id) return true
    for (const c of node.children) if (visit(c)) return true
    path.pop()
    return false
  }
  return visit(doc.root) ? path : []
}

const ID_PREFIX: Record<string, string> = { wall: 'w', room: 'room', door: 'd', window: 'win' }

export function nextId(doc: MakeRoomDoc, type: string, taken = new Set<string>()): string {
  const used = new Set(taken)
  for (const [n] of walk(doc.root)) used.add(n.id)
  const prefix = ID_PREFIX[type] ?? type
  for (let i = 1; ; i++) {
    const id = `${prefix}${ID_PREFIX[type] ? '' : '-'}${i}`
    if (!used.has(id)) return id
  }
}

export function cloneDoc(doc: MakeRoomDoc): MakeRoomDoc {
  return structuredClone(doc)
}

export class DocError extends Error {}

export interface CreateInput {
  type: string
  parent?: string | null
  id?: string
  attrs?: Record<string, string | number | boolean>
  children?: CreateInput[]
  index?: number
}

function toAttrs(
  attrs: Record<string, string | number | boolean | null> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined) continue
    out[k] = String(v)
  }
  return out
}

const TYPE_NAME = /^[a-z][a-z0-9-]*$/
const SETTING_NAME = /^[a-zA-Z_][\w.-]*$/
/** Tags that mean something else in a design file, so they can't be parts. */
const NOT_PARTS = new Set(['design', 'type', 'setting'])

/** A type has to survive being written as a tag and read back, or the file won't open again. */
function checkType(type: string): void {
  if (!TYPE_NAME.test(type))
    throw new DocError(
      `"${type}" can't be a part type. Types are lower case letters, digits and dashes, like "side-table".`,
    )
  if (NOT_PARTS.has(type))
    throw new DocError(`"${type}" is not a part. To make a new kind of part, use define_type.`)
}

function checkSettingNames(attrs: Record<string, unknown> | undefined): void {
  for (const k of Object.keys(attrs ?? {}))
    if (!SETTING_NAME.test(k))
      throw new DocError(`"${k}" can't be a setting name. Use letters, digits, dashes and underscores.`)
}

/** Add a node (and any nested children). Returns the new node ids in creation order. */
export function createNode(doc: MakeRoomDoc, input: CreateInput): string[] {
  const parent = input.parent ? findNode(doc, input.parent) : doc.root
  if (!parent) throw new DocError(`No part with id "${input.parent}"`)
  const created: string[] = []
  const taken = new Set<string>()
  const build = (inp: CreateInput): MakeRoomNode => {
    checkType(inp.type)
    checkSettingNames(inp.attrs)
    let id = inp.id
    if (id) {
      if (findNode(doc, id) || taken.has(id)) throw new DocError(`The id "${id}" is already used`)
    } else id = nextId(doc, inp.type, taken)
    taken.add(id)
    created.push(id)
    return { id, type: inp.type, attrs: toAttrs(inp.attrs), children: (inp.children ?? []).map(build) }
  }
  const node = build(input)
  const index = input.index ?? parent.children.length
  parent.children.splice(Math.max(0, Math.min(index, parent.children.length)), 0, node)
  return created
}

/** Change attributes. A null value removes the attribute. */
export function updateNode(
  doc: MakeRoomDoc,
  id: string,
  attrs: Record<string, string | number | boolean | null>,
  opts: { parent?: string | null; index?: number } = {},
): MakeRoomNode {
  const node = findNode(doc, id)
  if (!node) throw new DocError(`No part with id "${id}"`)
  if (id === 'design' && opts.parent !== undefined) throw new DocError("The design itself can't move")
  checkSettingNames(attrs)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'id' || k === 'type') continue
    if (v === null || v === undefined || v === '') delete node.attrs[k]
    else node.attrs[k] = String(v)
  }
  if (opts.parent !== undefined) {
    const target = opts.parent ? findNode(doc, opts.parent) : doc.root
    if (!target) throw new DocError(`No part with id "${opts.parent}"`)
    if (ancestry(doc, target.id).some((n) => n.id === id)) throw new DocError("A part can't go inside itself")
    const from = findParent(doc, id)!
    from.children = from.children.filter((c) => c !== node)
    const index = opts.index ?? target.children.length
    target.children.splice(Math.max(0, Math.min(index, target.children.length)), 0, node)
  }
  return node
}

export function deleteNode(doc: MakeRoomDoc, id: string): void {
  if (id === 'design') throw new DocError("The design itself can't be deleted")
  const parent = findParent(doc, id)
  if (!parent) throw new DocError(`No part with id "${id}"`)
  parent.children = parent.children.filter((c) => c.id !== id)
}

export function countNodes(doc: MakeRoomDoc): number {
  let n = 0
  for (const _ of walk(doc.root)) n++
  return n - 1
}
