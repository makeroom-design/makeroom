// Import a plan: a picture to trace, a .makeroom file, or a Make Room viewer (.html) that carries its design.

import { api } from '../api'
import { pictureMarkup, uploadPicture } from '../editor/picture'
import { designPath, go } from '../router'

const stem = (name: string) => name.replace(/\.[^.]+$/, '') || 'Imported plan'

/** The design markup a Make Room viewer file carries, if any. */
export function markupFromViewer(html: string): string | null {
  const m =
    /<script type="application\/x-(?:makeroom|shape)" id="(?:makeroom|shape)-markup">([\s\S]*?)<\/script>/.exec(
      html,
    )
  if (!m) return null
  return m[1].replace(/<\\\/script>/g, '</script>')
}

export async function importFile(file: File): Promise<void> {
  if (file.type.startsWith('image/')) {
    const { src, aspect } = await uploadPicture(file)
    const markup = `<makeroom-design units="ft" ceiling="10ft">\n  ${pictureMarkup(src, aspect, 'ft')}\n</makeroom-design>\n`
    const { name } = await api.create(stem(file.name), undefined, markup)
    go(`${designPath(name)}?trace=1`)
    return
  }
  const text = await file.text()
  const markup = file.name.endsWith('.html') ? markupFromViewer(text) : text
  if (!markup?.includes('<makeroom-design'))
    throw new Error(`${file.name} isn't a picture, a .makeroom file or a Make Room viewer.`)
  const { name } = await api.create(stem(file.name), undefined, markup)
  go(designPath(name))
}
