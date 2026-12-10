import { coreRegistry, Hub, parseMakeRoom } from '@makeroom/engine'
import { fullRegistry } from '@makeroom/packs'
import { describe, expect, it } from 'vitest'
import { checksText, guideText } from '../src/local/guide'
import { FolderStore } from '../src/local/store'

/** A folder in memory that behaves like the browser's folder handles. */
class FakeDir {
  kind = 'directory' as const
  items = new Map<string, FakeDir | FakeFile>()
  constructor(public name: string) {}
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    let item = this.items.get(name)
    if (!item && opts?.create) {
      item = new FakeFile(name)
      this.items.set(name, item)
    }
    if (item?.kind !== 'file') throw new DOMException('Not found', 'NotFoundError')
    return item
  }
  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    let item = this.items.get(name)
    if (!item && opts?.create) {
      item = new FakeDir(name)
      this.items.set(name, item)
    }
    if (item?.kind !== 'directory') throw new DOMException('Not found', 'NotFoundError')
    return item
  }
  async removeEntry(name: string) {
    if (!this.items.delete(name)) throw new DOMException('Not found', 'NotFoundError')
  }
  async *entries() {
    yield* this.items.entries()
  }
  async *keys() {
    yield* this.items.keys()
  }
}

class FakeFile {
  kind = 'file' as const
  data: Blob = new Blob([])
  modified = 0
  constructor(public name: string) {}
  async getFile() {
    return new File([this.data], this.name, { lastModified: this.modified })
  }
  async createWritable() {
    let next: Blob = new Blob([])
    return {
      write: async (d: string | Blob | ArrayBuffer) => {
        next = new Blob([d])
      },
      close: async () => {
        this.data = next
        this.modified = Date.now()
      },
    }
  }
}

const room = `<makeroom-design units="ft" ceiling="10ft">
  <makeroom-room id="r" name="Room" x="0" y="0" width="12ft" depth="10ft"></makeroom-room>
</makeroom-design>
`

function store() {
  const root = new FakeDir('Make Room designs')
  return { root, store: new FolderStore(root as unknown as FileSystemDirectoryHandle) }
}

describe('folder store', () => {
  it('saves designs as .makeroom files in the folder', async () => {
    const { root, store: s } = store()
    expect(await s.create('Flat', room)).toBe('Flat')
    expect(await s.create('Flat', room)).toBe('Flat 2')
    expect([...root.items.keys()]).toEqual(['Flat.makeroom', 'Flat 2.makeroom'])
    expect(await s.read('Flat')).toBe(room)
    expect((await s.list()).map((f) => f.name).sort()).toEqual(['Flat', 'Flat 2'])
  })

  it('renames, duplicates and trashes, carrying the thumbnail along', async () => {
    const { root, store: s } = store()
    await s.create('Flat', room)
    await s.writeThumb('Flat', new Blob(['png']))
    expect(await s.rename('Flat', 'Home')).toBe('Home')
    expect((await s.list())[0]).toMatchObject({ name: 'Home', hasThumb: true })
    expect(await s.duplicate('Home')).toBe('Home copy')
    expect((await s.list()).every((f) => f.hasThumb)).toBe(true)
    await expect(s.rename('Home', 'Home copy')).rejects.toThrow('already')
    await s.trash('Home')
    expect((await s.list()).map((f) => f.name)).toEqual(['Home copy'])
    const trash = root.items.get('.trash') as FakeDir
    expect([...trash.items.keys()][0]).toMatch(/^Home .*\.(?:makeroom|shape)$/)
  })

  it('ignores files that are not designs', async () => {
    const { root, store: s } = store()
    await s.writeNote(null, 'MAKEROOM.md', 'guide')
    await s.writeNote('checks', 'Flat.md', 'report')
    await s.writeExport('Flat.html', new Blob(['x']))
    expect(await s.list()).toEqual([])
    expect(await s.readNote('checks', 'Flat.md')).toBe('report')
    expect(await s.readNote('checks', 'Other.md')).toBeNull()
    expect([...root.items.keys()].sort()).toEqual(['MAKEROOM.md', 'checks', 'exports'])
  })

  it('stores a picture once by its content', async () => {
    const { store: s } = store()
    const a = await s.writeAsset(new Blob(['plan']), 'png')
    expect(a).toMatch(/^assets\/[0-9a-f]{16}\.png$/)
    expect(await s.writeAsset(new Blob(['plan']), 'png')).toBe(a)
    expect(await s.assetUrl(a)).toMatch(/^blob:/)
    expect(await s.assetUrl('assets/../secret')).toBeNull()
  })
})

describe('edits made to the file from outside', () => {
  it('show up as an agent run that can be undone in one go', async () => {
    const { store: s } = store()
    await s.create('Flat', room)
    const hub = new Hub(s, coreRegistry())
    hub.fileEditor = { who: 'Agent', agent: true }
    const f = await hub.open('Flat')
    await s.write('Flat', room.replace('12ft', '14ft'))
    await hub.reloadFromDisk('Flat')
    await s.write('Flat', room.replace('12ft', '16ft'))
    await hub.reloadFromDisk('Flat')
    expect(f.doc.root.children[0].attrs.width).toBe('16ft')
    expect(hub.activityView(f).agents.map((a) => a.name)).toEqual(['Agent'])
    expect(hub.undoRun('Flat')).toBe(2)
    expect(f.doc.root.children[0].attrs.width).toBe('12ft')
    await hub.flush()
    expect(await s.read('Flat')).toContain('width="12ft"')
  })

  it('keeps the last good design when the file has a markup error', async () => {
    const { store: s } = store()
    await s.create('Flat', room)
    const hub = new Hub(s, coreRegistry())
    const f = await hub.open('Flat')
    await s.write('Flat', room.replace('</makeroom-room>', ''))
    await hub.reloadFromDisk('Flat')
    expect(f.error).toBeTruthy()
    expect(f.doc.root.children).toHaveLength(1)
    await s.write('Flat', room)
    await hub.reloadFromDisk('Flat')
    expect(f.error).toBeUndefined()
  })
})

describe('files for agents', () => {
  it('writes a guide that lists every part and material', () => {
    const registry = fullRegistry()
    const guide = guideText(registry)
    expect(guide).toContain('<makeroom-design units="ft"')
    for (const t of registry.types.values())
      if (t.type !== 'design') expect(guide).toContain(`<makeroom-${t.type}>`)
    expect(guide).toContain('`oak`')
  })

  it('reports problems and markup errors in plain words', async () => {
    const { buildScene, runChecks } = await import('@makeroom/engine')
    const scene = buildScene(parseMakeRoom(room), fullRegistry())
    const ok = checksText('Flat', { scene, problems: runChecks(scene) }, true)
    expect(ok).toContain('## Status: no problems')
    expect(ok).toContain('- Room (r): 12 ft × 10 ft, 120 sq ft')
    expect(ok).toContain('checks/Flat plan.png')
    expect(checksText('Flat', { error: 'Line 3: oops' }, false)).toContain('## Status: markup error')
  })
})
