// .makeroom files are web-style markup: <makeroom-wall id="w2" length="12ft">…</makeroom-wall>
// Tag = part type. Nesting = attachment. Attributes = settings.

import type { MakeRoomDoc, MakeRoomNode, RecipeDef, RecipeShape } from './doc.ts'
import { emptyDoc, nextId, walk } from './doc.ts'

export class MarkupError extends Error {
  constructor(
    message: string,
    public line: number,
  ) {
    super(`Line ${line}: ${message}`)
  }
}

interface RawEl {
  tag: string
  attrs: Record<string, string>
  children: RawEl[]
  line: number
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decode(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#')
      return String.fromCodePoint(e[1] === 'x' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)))
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

function encode(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function parseRaw(text: string): RawEl[] {
  const root: RawEl = { tag: '#root', attrs: {}, children: [], line: 1 }
  const stack: RawEl[] = [root]
  let i = 0
  let line = 1
  const advance = (to: number) => {
    for (let k = i; k < to; k++) if (text[k] === '\n') line++
    i = to
  }
  while (i < text.length) {
    const lt = text.indexOf('<', i)
    if (lt === -1) break
    advance(lt)
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i)
      if (end === -1) throw new MarkupError('Comment never closes', line)
      advance(end + 3)
      continue
    }
    if (text.startsWith('<!', i) || text.startsWith('<?', i)) {
      const end = text.indexOf('>', i)
      // Without this the reader would start over from the top, forever.
      if (end === -1) throw new MarkupError(`"${text.slice(i, i + 2)}" never closes`, line)
      advance(end + 1)
      continue
    }
    if (text[i + 1] === '/') {
      const end = text.indexOf('>', i)
      if (end === -1) throw new MarkupError('A closing tag never closes', line)
      const tag = current(
        text
          .slice(i + 2, end)
          .trim()
          .toLowerCase(),
      )
      const top = stack[stack.length - 1]
      if (top.tag !== tag) throw new MarkupError(`Found </${tag}> but <${top.tag}> is still open`, line)
      stack.pop()
      advance(end + 1)
      continue
    }
    const tagMatch = /^<([a-zA-Z][\w-]*)/.exec(text.slice(i, i + 80))
    if (!tagMatch) throw new MarkupError('Stray "<"', line)
    const el: RawEl = { tag: current(tagMatch[1].toLowerCase()), attrs: {}, children: [], line }
    let j = i + tagMatch[0].length
    const attrRe = /\s*([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/=`]+)))?/y
    let selfClose = false
    for (;;) {
      while (/\s/.test(text[j] ?? '')) j++
      if (text[j] === '>') {
        j++
        break
      }
      if (text.startsWith('/>', j)) {
        selfClose = true
        j += 2
        break
      }
      if (j >= text.length) throw new MarkupError(`<${el.tag}> never closes`, line)
      attrRe.lastIndex = j
      const m = attrRe.exec(text)
      if (!m) throw new MarkupError(`Can't read the attributes of <${el.tag}>`, line)
      el.attrs[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '')
      j = attrRe.lastIndex
    }
    stack[stack.length - 1].children.push(el)
    if (!selfClose) stack.push(el)
    advance(j)
  }
  if (stack.length > 1)
    throw new MarkupError(`<${stack[stack.length - 1].tag}> is never closed`, stack[stack.length - 1].line)
  return root.children
}

/**
 * Designs written before the app was called Make Room use shape- tags. They are read as the new tags,
 * so they still open and are saved with the new ones.
 */
const current = (tag: string) => (tag.startsWith('shape-') ? `makeroom-${tag.slice(6)}` : tag)

function typeOf(tag: string, line: number): string {
  if (!tag.startsWith('makeroom-'))
    throw new MarkupError(`<${tag}> isn't a Make Room tag. Tags start with "makeroom-".`, line)
  return tag.slice('makeroom-'.length)
}

function toRecipeShape(el: RawEl): RecipeShape {
  return { kind: typeOf(el.tag, el.line), attrs: el.attrs, children: el.children.map(toRecipeShape) }
}

function toRecipe(el: RawEl): RecipeDef {
  const { name, ...attrs } = el.attrs
  if (!name) throw new MarkupError('<makeroom-type> needs a name', el.line)
  const settings: Record<string, string>[] = []
  const shapes: RecipeShape[] = []
  for (const c of el.children) {
    if (c.tag === 'makeroom-setting') settings.push(c.attrs)
    else shapes.push(toRecipeShape(c))
  }
  return { name, attrs, settings, shapes }
}

export function parseMakeRoom(text: string): MakeRoomDoc {
  const els = parseRaw(text)
  const designEl = els.find((e) => e.tag === 'makeroom-design')
  const doc = emptyDoc()
  if (!designEl) {
    if (els.length) throw new MarkupError('A .makeroom file starts with <makeroom-design>', els[0].line)
    return doc
  }
  doc.root.attrs = { ...designEl.attrs }
  delete doc.root.attrs.id
  const pending: MakeRoomNode[] = []
  const seen = new Set<string>()
  const toNode = (el: RawEl): MakeRoomNode => {
    const { id, ...attrs } = el.attrs
    const node: MakeRoomNode = { id: id ?? '', type: typeOf(el.tag, el.line), attrs, children: [] }
    if (id) {
      if (seen.has(id)) throw new MarkupError(`The id "${id}" is used twice`, el.line)
      seen.add(id)
    } else pending.push(node)
    node.children = el.children.map(toNode)
    return node
  }
  for (const el of designEl.children) {
    if (el.tag === 'makeroom-type') doc.types.push(toRecipe(el))
    else doc.root.children.push(toNode(el))
  }
  for (const node of pending) {
    node.id = nextId(doc, node.type)
  }
  return doc
}

function attrsText(attrs: Record<string, string>, first?: [string, string]): string {
  const parts: string[] = []
  if (first) parts.push(`${first[0]}="${encode(first[1])}"`)
  for (const [k, v] of Object.entries(attrs)) parts.push(`${k}="${encode(v)}"`)
  return parts.length ? ` ${parts.join(' ')}` : ''
}

export function serializeMakeRoom(doc: MakeRoomDoc): string {
  const out: string[] = [`<makeroom-design${attrsText(doc.root.attrs)}>`]
  const shapeLine = (s: RecipeShape, depth: number) => {
    const pad = '  '.repeat(depth)
    if (!s.children.length) out.push(`${pad}<makeroom-${s.kind}${attrsText(s.attrs)}></makeroom-${s.kind}>`)
    else {
      out.push(`${pad}<makeroom-${s.kind}${attrsText(s.attrs)}>`)
      for (const c of s.children) shapeLine(c, depth + 1)
      out.push(`${pad}</makeroom-${s.kind}>`)
    }
  }
  for (const t of doc.types) {
    out.push(`  <makeroom-type${attrsText(t.attrs, ['name', t.name])}>`)
    for (const s of t.settings) out.push(`    <makeroom-setting${attrsText(s)}></makeroom-setting>`)
    for (const s of t.shapes) shapeLine(s, 2)
    out.push('  </makeroom-type>')
  }
  const nodeLine = (n: MakeRoomNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const open = `${pad}<makeroom-${n.type}${attrsText(n.attrs, ['id', n.id])}>`
    if (!n.children.length) out.push(`${open}</makeroom-${n.type}>`)
    else {
      out.push(open)
      for (const c of n.children) nodeLine(c, depth + 1)
      out.push(`${pad}</makeroom-${n.type}>`)
    }
  }
  for (const n of doc.root.children) nodeLine(n, 1)
  out.push('</makeroom-design>')
  return `${out.join('\n')}\n`
}

/** Markup for one node and its children, as an agent would write it. */
export function nodeMarkup(node: MakeRoomNode): string {
  const doc = emptyDoc()
  doc.root.children = [node]
  return serializeMakeRoom(doc)
    .split('\n')
    .slice(1, -2)
    .map((l) => l.slice(2))
    .join('\n')
}

/** Parse a fragment like `<makeroom-sofa x="3ft"></makeroom-sofa>` into create inputs. */
export function parseFragment(
  text: string,
): { type: string; id?: string; attrs: Record<string, string>; children: any[] }[] {
  const els = parseRaw(text)
  const conv = (el: RawEl): any => {
    const { id, ...attrs } = el.attrs
    return { type: typeOf(el.tag, el.line), id, attrs, children: el.children.map(conv) }
  }
  return els.map(conv)
}

export function allIds(doc: MakeRoomDoc): string[] {
  return [...walk(doc.root)].map(([n]) => n.id)
}
