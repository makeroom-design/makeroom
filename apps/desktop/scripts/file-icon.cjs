// Draws the icon .makeroom files get in Finder: a page with the Make Room mark. Run with:
//   pnpm exec electron scripts/file-icon.cjs && iconutil -c icns build/makeroom-file.iconset -o build/makeroom-file.icns
const { app, BrowserWindow } = require('electron')
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

app.dock?.hide()
app.whenReady().then(async () => {
  const logo = readFileSync(join(__dirname, '../../web/public/favicon.svg'), 'utf8')
  const paths = [...logo.matchAll(/<path d="([^"]+)"/g)].map((m) => `<path d="${m[1]}"/>`).join('')
  // A page with a folded corner, the mark in the middle and the file type at the foot.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs>
      <filter id="s" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#23282B" flood-opacity="0.22"/>
      </filter>
      <linearGradient id="p" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F4F2EC"/>
      </linearGradient>
    </defs>
    <path filter="url(#s)" fill="url(#p)" stroke="#D6D1C5" stroke-width="6"
      d="M232 92 h380 l200 200 v584 a56 56 0 0 1 -56 56 h-524 a56 56 0 0 1 -56 -56 v-728 a56 56 0 0 1 56 -56 z"/>
    <path fill="#E4E0D6" stroke="#D6D1C5" stroke-width="6" stroke-linejoin="round"
      d="M612 92 l200 200 h-150 a50 50 0 0 1 -50 -50 z"/>
    <g fill="#23282B" transform="translate(512 520) scale(0.3) translate(-600 -600)">${paths}</g>
    <text x="512" y="842" text-anchor="middle" font-family="-apple-system, Helvetica Neue, Helvetica, Arial"
      font-size="54" font-weight="700" letter-spacing="7" fill="#2F7F73">MAKEROOM</text>
  </svg>`
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, frame: false, transparent: true })
  await win.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(`<body style="margin:0;background:transparent">${svg}</body>`)}`,
  )
  await new Promise((r) => setTimeout(r, 500))
  const shot = await win.webContents.capturePage()
  const dir = join(__dirname, '../build/makeroom-file.iconset')
  mkdirSync(dir, { recursive: true })
  for (const size of [16, 32, 128, 256, 512]) {
    writeFileSync(
      join(dir, `icon_${size}x${size}.png`),
      shot.resize({ width: size, height: size, quality: 'best' }).toPNG(),
    )
    writeFileSync(
      join(dir, `icon_${size}x${size}@2x.png`),
      shot.resize({ width: size * 2, height: size * 2, quality: 'best' }).toPNG(),
    )
  }
  app.quit()
})
