// Makes the picture shown when a link to each page is shared: public/og.png for the homepage, and
// public/og/<page>.png for every other page. Run from apps/site with: node og/make.mjs
// Each picture is og.html opened in Chrome with that page's headline, first sentence and capture.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const site = join(here, '..')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// The page data imports its captures the way Astro does. Here a capture is just its path on disk.
registerHooks({
  load(url, context, next) {
    if (!url.endsWith('.png')) return next(url, context)
    const source = `export default { src: ${JSON.stringify(fileURLToPath(url))} }`
    return { format: 'module', shortCircuit: true, source }
  },
})
const { PAGES } = await import('../src/data/pages.ts')

const app = (name) => join(site, 'src/assets/app', name)
const firstSentence = (text) => `${text.split('. ')[0].replace(/\.$/, '')}.`
/** The capture with the app's panels cut away, when there is one. */
const cropped = (file) => {
  const crop = file.replace(/\.png$/, '-crop.png')
  return existsSync(crop) ? crop : file
}

const pictures = [
  // These three pages keep their words in their own .astro files. Change them here too.
  {
    out: 'og.png',
    h: 'Design any space with your agent.',
    p: 'The AI floor plan and 3D room design app for Mac.',
    img: join(here, 'flat.png'),
    look: 'center',
    w: 632,
  },
  {
    out: 'og/whats-new.png',
    h: "What's new",
    p: 'Every change to Make Room, newest first.',
    img: app('studio-walk-canvas.png'),
    look: 'frame',
  },
  {
    out: 'og/how-to-draw-a-floor-plan.png',
    h: 'How to draw a floor plan',
    p: 'Here is each step, with what to watch for.',
    img: app('2bhk-plan-crop.png'),
  },
  ...PAGES.map((page) => ({
    out: `og/${page.slug}.png`,
    h: page.h1.join(' '),
    p: firstSentence(page.lede),
    img: cropped(page.window.src),
  })),
]

mkdirSync(join(site, 'public/og'), { recursive: true })
for (const { out, ...words } of pictures) {
  const url = pathToFileURL(join(here, 'og.html'))
  for (const [k, v] of Object.entries(words)) url.searchParams.set(k, k === 'img' ? pathToFileURL(v).href : v)
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--hide-scrollbars',
      '--window-size=1200,630',
      '--virtual-time-budget=3000',
      `--screenshot=${join(site, 'public', out)}`,
      url.href,
    ],
    { stdio: 'ignore' },
  )
  console.log(out)
}
