// Designs are plain .makeroom files in a folder the person picked. The browser reads and writes them directly.
// Thumbnails, trash and saved templates sit in hidden folders next to them.

import type { DesignStore } from '@makeroom/engine'
import type { FileInfo } from '../backend'

export type { FileInfo }

export class StoreError extends Error {}

export function cleanName(raw: string): string {
  const name = raw
    .replace(/\.(?:makeroom|shape)$/i, '')
    .replace(/[/\\:*?"<>|\0]/g, '-')
    .trim()
  if (!name || name.startsWith('.')) throw new StoreError(`"${raw}" can't be a file name`)
  if (name.length > 120) throw new StoreError('File names can be at most 120 characters')
  return name
}

type Dir = FileSystemDirectoryHandle

const EXT = '.makeroom'
const OLD_EXT = '.shape'

/** Designs made before the app was called Make Room end in .shape. Give them the new ending, once. */
async function adopt(dir: Dir): Promise<void> {
  const names: string[] = []
  for await (const [key, handle] of dir.entries()) if (handle.kind === 'file') names.push(key)
  for (const key of names) {
    if (!key.endsWith(OLD_EXT) || key.startsWith('.')) continue
    const to = `${key.slice(0, -OLD_EXT.length)}${EXT}`
    if (names.includes(to)) continue
    try {
      const file = await fileIn(dir, key)
      if (!file) continue
      await writeIn(dir, to, await file.text())
      await removeIn(dir, key)
    } catch {}
  }
}

const missing = (e: unknown) => (e as DOMException)?.name === 'NotFoundError'

async function fileIn(dir: Dir, name: string): Promise<File | null> {
  try {
    return await (await dir.getFileHandle(name)).getFile()
  } catch (e) {
    if (missing(e)) return null
    throw e
  }
}

async function writeIn(dir: Dir, name: string, data: string | Blob | ArrayBuffer): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true })
  // The browser writes to a temp file and swaps it in on close, so a crash never leaves half a design.
  const w = await handle.createWritable()
  await w.write(data)
  await w.close()
}

async function removeIn(dir: Dir, name: string): Promise<void> {
  try {
    await dir.removeEntry(name)
  } catch (e) {
    if (!missing(e)) throw e
  }
}

export class FolderStore implements DesignStore {
  private urls = new Map<string, { stamp: number; url: string }>()

  constructor(public root: Dir) {}

  private sub(name: string, create = true): Promise<Dir> {
    return this.root.getDirectoryHandle(name, { create })
  }

  private async subIfThere(name: string): Promise<Dir | null> {
    try {
      return await this.sub(name, false)
    } catch (e) {
      if (missing(e) || (e as DOMException)?.name === 'TypeMismatchError') return null
      throw e
    }
  }

  async exists(name: string): Promise<boolean> {
    return (await fileIn(this.root, `${cleanName(name)}.makeroom`)) !== null
  }

  async list(): Promise<FileInfo[]> {
    const thumbs = new Map<string, number>()
    const thumbDir = await this.subIfThere('.thumbs')
    if (thumbDir)
      for await (const [key, handle] of thumbDir.entries())
        if (handle.kind === 'file')
          thumbs.set(key, (await (handle as FileSystemFileHandle).getFile()).lastModified)
    await adopt(this.root)
    const out: FileInfo[] = []
    for await (const [key, handle] of this.root.entries()) {
      if (handle.kind !== 'file' || !key.endsWith('.makeroom') || key.startsWith('.')) continue
      const file = await (handle as FileSystemFileHandle).getFile()
      const name = key.slice(0, -EXT.length)
      const thumbAt = thumbs.get(`${name}.png`) ?? 0
      out.push({ name, updatedAt: file.lastModified, size: file.size, hasThumb: thumbAt > 0, thumbAt })
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async read(name: string): Promise<string> {
    const file = await fileIn(this.root, `${cleanName(name)}.makeroom`)
    if (!file) throw new StoreError(`No design called "${name}"`)
    return file.text()
  }

  async write(name: string, text: string): Promise<void> {
    await writeIn(this.root, `${cleanName(name)}.makeroom`, text)
  }

  async create(name: string, text: string): Promise<string> {
    const original = cleanName(name)
    let base = original
    let n = 2
    while (await this.exists(base)) base = `${original} ${n++}`
    await this.write(base, text)
    return base
  }

  async rename(from: string, to: string): Promise<string> {
    const source = cleanName(from)
    const target = cleanName(to)
    if (source === target) return target
    if (await this.exists(target)) throw new StoreError(`There is already a design called "${target}"`)
    await this.write(target, await this.read(source))
    await removeIn(this.root, `${source}.makeroom`)
    const thumbs = await this.subIfThere('.thumbs')
    const thumb = thumbs && (await fileIn(thumbs, `${source}.png`))
    if (thumbs && thumb) {
      await writeIn(thumbs, `${target}.png`, thumb)
      await removeIn(thumbs, `${source}.png`)
    }
    return target
  }

  async duplicate(name: string): Promise<string> {
    const copy = await this.create(`${cleanName(name)} copy`, await this.read(name))
    const thumbs = await this.subIfThere('.thumbs')
    const thumb = thumbs && (await fileIn(thumbs, `${cleanName(name)}.png`))
    if (thumbs && thumb) await writeIn(thumbs, `${copy}.png`, thumb)
    return copy
  }

  /** Deleted designs go to a .trash folder inside the Make Room folder, so nothing is lost by accident. */
  async trash(name: string): Promise<void> {
    const clean = cleanName(name)
    const text = await this.read(clean)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    await writeIn(await this.sub('.trash'), `${clean} ${stamp}.makeroom`, text)
    await removeIn(this.root, `${clean}.makeroom`)
    const thumbs = await this.subIfThere('.thumbs')
    if (thumbs) await removeIn(thumbs, `${clean}.png`)
  }

  /** Pictures people import (plans to trace), stored once by content. Returns the path designs use. */
  async writeAsset(data: Blob, ext: string): Promise<string> {
    const clean =
      ext
        .replace(/[^a-z0-9]/gi, '')
        .toLowerCase()
        .slice(0, 5) || 'png'
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', await data.arrayBuffer()))
    const hex = [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
    await writeIn(await this.sub('assets'), `${hex}.${clean}`, data)
    return `assets/${hex}.${clean}`
  }

  /** A URL the page can show for a file in the folder, or null when it isn't there. */
  private async urlFor(folder: string, name: string): Promise<string | null> {
    const dir = await this.subIfThere(folder)
    const file = dir && (await fileIn(dir, name))
    if (!file) return null
    const key = `${folder}/${name}`
    const had = this.urls.get(key)
    if (had?.stamp === file.lastModified) return had.url
    // Something on screen may still show the old picture for a moment.
    if (had) setTimeout(() => URL.revokeObjectURL(had.url), 10_000)
    const url = URL.createObjectURL(file)
    this.urls.set(key, { stamp: file.lastModified, url })
    return url
  }

  assetUrl(src: string): Promise<string | null> {
    const name = src.replace(/^assets\//, '')
    if (!/^[\w.-]+$/.test(name)) return Promise.resolve(null)
    return this.urlFor('assets', name)
  }

  thumbUrl(name: string): Promise<string | null> {
    return this.urlFor('.thumbs', `${cleanName(name)}.png`)
  }

  async writeThumb(name: string, png: Blob): Promise<void> {
    await writeIn(await this.sub('.thumbs'), `${cleanName(name)}.png`, png)
  }

  /** Finished exports go in an exports folder inside the Make Room folder. */
  async writeExport(fileName: string, data: Blob): Promise<string> {
    const clean = fileName.replace(/[/\\:*?"<>|\0]/g, '-').trim()
    if (!clean || clean.startsWith('.')) throw new StoreError('Bad export name')
    await writeIn(await this.sub('exports'), clean, data)
    return clean
  }

  exportUrl(fileName: string): Promise<string | null> {
    return this.urlFor('exports', fileName)
  }

  async saveTemplate(label: string, markup: string): Promise<string> {
    const id = cleanName(label)
    await writeIn(await this.sub('.templates'), `${id}.makeroom`, markup)
    return id
  }

  async userTemplates(): Promise<{ id: string; label: string; markup: string }[]> {
    const dir = await this.subIfThere('.templates')
    if (!dir) return []
    await adopt(dir)
    const out = []
    for await (const [key, handle] of dir.entries()) {
      if (handle.kind !== 'file' || !key.endsWith('.makeroom')) continue
      const label = key.slice(0, -EXT.length)
      out.push({
        id: `mine:${label}`,
        label,
        markup: await (await (handle as FileSystemFileHandle).getFile()).text(),
      })
    }
    return out.sort((a, b) => a.label.localeCompare(b.label))
  }

  /** Files Make Room writes for agents to read: the guide, check results, pictures. */
  async readNote(folder: string | null, name: string): Promise<string | null> {
    const dir = folder ? await this.subIfThere(folder) : this.root
    const file = dir && (await fileIn(dir, name))
    return file ? file.text() : null
  }

  async writeNote(folder: string | null, name: string, data: string | Blob): Promise<void> {
    await writeIn(folder ? await this.sub(folder) : this.root, name, data)
  }

  async removeNote(folder: string | null, name: string): Promise<void> {
    const dir = folder ? await this.subIfThere(folder) : this.root
    if (dir) await removeIn(dir, name)
  }
}
