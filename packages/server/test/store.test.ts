import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { FileStore } from '../src/store.ts'

test('designs with the old .shape ending get the new one and keep their content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'makeroom-store-'))
  try {
    await writeFile(join(dir, 'Old flat.shape'), '<makeroom-design></makeroom-design>')
    await writeFile(join(dir, 'Both.shape'), '<makeroom-design units="m"></makeroom-design>')
    await writeFile(join(dir, 'Both.makeroom'), '<makeroom-design></makeroom-design>')
    const store = new FileStore(dir)
    expect((await store.list()).map((f) => f.name).sort()).toEqual(['Both', 'Old flat'])
    // A design that exists under both endings is left alone, so nothing is overwritten.
    expect((await readdir(dir)).sort()).toEqual(['Both.makeroom', 'Both.shape', 'Old flat.makeroom'])
    expect(await store.read('Old flat')).toBe('<makeroom-design></makeroom-design>')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
