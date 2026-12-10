// Designs are plain .makeroom files in one folder. Thumbnails and trash sit in hidden folders next to them.

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface FileInfo {
  name: string
  updatedAt: number
  size: number
  hasThumb: boolean
  /** When the thumbnail was last written, so the window knows to show the new one. */
  thumbAt: number
}

export class StoreError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const EXT = '.makeroom'
const OLD_EXT = '.shape'

export function cleanName(raw: string): string {
  const name = raw
    .replace(/\.(?:makeroom|shape)$/i, '')
    .replace(/[/\\:*?"<>|\0]/g, '-')
    .trim()
  if (!name || name.startsWith('.')) throw new StoreError(`"${raw}" can't be a file name`)
  if (name.length > 120) throw new StoreError('File names can be at most 120 characters')
  return name
}

export class FileStore {
  constructor(public dir: string) {}

  async init(): Promise<void> {
    await mkdir(join(this.dir, '.thumbs'), { recursive: true })
  }

  path(name: string): string {
    return join(this.dir, `${cleanName(name)}.makeroom`)
  }

  thumbPath(name: string): string {
    return join(this.dir, '.thumbs', `${cleanName(name)}.png`)
  }

  exists(name: string): boolean {
    return existsSync(this.path(name))
  }

  /** Designs made before the app was called Make Room end in .shape. Give them the new ending, once. */
  async adopt(dir = this.dir): Promise<void> {
    if (!existsSync(dir)) return
    for (const f of await readdir(dir)) {
      if (!f.endsWith(OLD_EXT) || f.startsWith('.')) continue
      const to = join(dir, `${f.slice(0, -OLD_EXT.length)}${EXT}`)
      if (!existsSync(to)) await rename(join(dir, f), to).catch(() => {})
    }
  }

  async list(): Promise<FileInfo[]> {
    await this.adopt()
    const entries = await readdir(this.dir, { withFileTypes: true })
    const out: FileInfo[] = []
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.makeroom') || e.name.startsWith('.')) continue
      const name = e.name.slice(0, -EXT.length)
      const st = await stat(join(this.dir, e.name))
      const thumb = await stat(this.thumbPath(name)).catch(() => null)
      out.push({
        name,
        updatedAt: st.mtimeMs,
        size: st.size,
        hasThumb: thumb !== null,
        thumbAt: thumb?.mtimeMs ?? 0,
      })
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async read(name: string): Promise<string> {
    try {
      return await readFile(this.path(name), 'utf8')
    } catch {
      throw new StoreError(`No design called "${name}"`, 404)
    }
  }

  private writes = 0

  /** Write through a temp file so a crash never leaves half a design. */
  async write(name: string, text: string): Promise<void> {
    const target = this.path(name)
    // A name of its own for every write, so two writes of one design can't trip over each other.
    const tmp = join(this.dir, `.${cleanName(name)}.${process.pid}.${++this.writes}.tmp`)
    try {
      await writeFile(tmp, text, 'utf8')
      await rename(tmp, target)
    } catch (e) {
      await rm(tmp, { force: true }).catch(() => {})
      throw e
    }
  }

  async create(name: string, text: string): Promise<string> {
    let base = cleanName(name)
    let n = 2
    const original = base
    while (this.exists(base)) base = `${original} ${n++}`
    await this.write(base, text)
    return base
  }

  async rename(from: string, to: string): Promise<string> {
    const target = cleanName(to)
    if (cleanName(from) === target) return target
    if (this.exists(target)) throw new StoreError(`There is already a design called "${target}"`, 409)
    await rename(this.path(from), this.path(target))
    if (existsSync(this.thumbPath(from))) await rename(this.thumbPath(from), this.thumbPath(target))
    return target
  }

  async duplicate(name: string): Promise<string> {
    const text = await this.read(name)
    const copy = await this.create(`${cleanName(name)} copy`, text)
    if (existsSync(this.thumbPath(name))) await copyFile(this.thumbPath(name), this.thumbPath(copy))
    return copy
  }

  async trash(name: string): Promise<void> {
    const trash = join(this.dir, '.trash')
    await mkdir(trash, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    await rename(this.path(name), join(trash, `${cleanName(name)} ${stamp}.makeroom`))
    await rm(this.thumbPath(name), { force: true })
  }

  /** Bring the design last moved to the trash under this name back. Returns the name it has now. */
  async restore(name: string): Promise<string> {
    const clean = cleanName(name)
    const trash = join(this.dir, '.trash')
    // Trashed files are "<name> <time>.makeroom". The time sorts as text, so the last one is the newest.
    const stamped = /^(.*) \d{4}-\d\d-\d\dT[\d-]+Z\.makeroom$/
    const mine = (existsSync(trash) ? await readdir(trash) : [])
      .filter((f) => stamped.exec(f)?.[1] === clean)
      .sort()
    const last = mine[mine.length - 1]
    if (!last) throw new StoreError(`"${clean}" is not in the trash`, 404)
    let target = clean
    for (let n = 2; this.exists(target); n++) target = `${clean} ${n}`
    await rename(join(trash, last), this.path(target))
    return target
  }

  /** Pictures people import (plans to trace), stored once by content. Returns the path designs use. */
  async writeAsset(data: Buffer, ext: string): Promise<string> {
    const clean =
      ext
        .replace(/[^a-z0-9]/gi, '')
        .toLowerCase()
        .slice(0, 5) || 'png'
    const name = `${createHash('sha1').update(data).digest('hex').slice(0, 16)}.${clean}`
    await mkdir(join(this.dir, 'assets'), { recursive: true })
    await writeFile(join(this.dir, 'assets', name), data)
    return `assets/${name}`
  }

  assetPath(src: string): string {
    const name = src.replace(/^assets\//, '')
    if (!/^[\w.-]+$/.test(name)) throw new StoreError('Bad asset name')
    return join(this.dir, 'assets', name)
  }

  /** Finished exports go in an exports folder inside the Make Room folder. */
  async writeExport(fileName: string, data: Buffer): Promise<string> {
    const clean = fileName.replace(/[/\\:*?"<>|\0]/g, '-').trim()
    if (!clean || clean.startsWith('.')) throw new StoreError('Bad export name')
    await mkdir(join(this.dir, 'exports'), { recursive: true })
    const path = join(this.dir, 'exports', clean)
    await writeFile(path, data)
    return path
  }

  templatesDir(): string {
    return join(this.dir, '.templates')
  }

  /** Save a design as a starting point, with a picture of it for Home when there is one. */
  async saveTemplate(label: string, markup: string, picture?: Buffer): Promise<string> {
    const id = cleanName(label)
    await mkdir(this.templatesDir(), { recursive: true })
    await writeFile(join(this.templatesDir(), `${id}.makeroom`), markup, 'utf8')
    if (picture) await writeFile(this.templateThumbPath(id), picture)
    else await rm(this.templateThumbPath(id), { force: true })
    return id
  }

  templateThumbPath(label: string): string {
    return join(this.templatesDir(), `${cleanName(label)}.png`)
  }

  async userTemplates(): Promise<{ id: string; label: string; markup: string; thumb: boolean }[]> {
    if (!existsSync(this.templatesDir())) return []
    await this.adopt(this.templatesDir())
    const out = []
    for (const f of await readdir(this.templatesDir())) {
      if (!f.endsWith('.makeroom')) continue
      const label = f.slice(0, -EXT.length)
      out.push({
        id: `mine:${label}`,
        label,
        markup: await readFile(join(this.templatesDir(), f), 'utf8'),
        thumb: existsSync(this.templateThumbPath(label)),
      })
    }
    return out
  }

  async writeThumb(name: string, png: Buffer): Promise<void> {
    await writeFile(this.thumbPath(name), png)
  }
}
