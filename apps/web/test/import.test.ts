import { readFileSync } from 'node:fs'
import { buildScene, parseMakeRoom } from '@makeroom/engine'
import { expect, test } from 'vitest'
import { markupFromViewer } from '../src/home/importFile.ts'
import { registry } from '../src/registry.ts'

test('a viewer file carries its design back into Make Room', () => {
  const markup =
    '<makeroom-design units="ft"><makeroom-box id="b" name="x</script>y"></makeroom-box></makeroom-design>'
  const safe = markup.replace(/<\/script/gi, '<\\/script')
  const html = `<html><script type="application/x-makeroom" id="makeroom-markup">${safe}</script></html>`
  expect(markupFromViewer(html)).toBe(markup)
  expect(markupFromViewer('<html></html>')).toBeNull()
})

test('the bookshelf sample builds cleanly', () => {
  const doc = parseMakeRoom(
    readFileSync(new URL('../../../packages/server/templates/bookshelf.makeroom', import.meta.url), 'utf8'),
  )
  const scene = buildScene(doc, registry)
  expect(scene.errors).toEqual([])
  expect(scene.parts.get('shelf')!.z1).toBeGreaterThan(1500)
})

test('the bookshelf sample passes its checks', async () => {
  const { runChecks } = await import('@makeroom/engine')
  const doc = parseMakeRoom(
    readFileSync(new URL('../../../packages/server/templates/bookshelf.makeroom', import.meta.url), 'utf8'),
  )
  expect(runChecks(buildScene(doc, registry))).toEqual([])
})
