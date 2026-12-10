// Draws the menu bar icon from the logo. Run with: pnpm exec electron scripts/tray-icon.cjs
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

app.dock?.hide()
app.whenReady().then(async () => {
  const svg = readFileSync(join(__dirname, '../../web/public/favicon.svg'), 'utf8')
  const win = new BrowserWindow({ width: 144, height: 144, show: false, frame: false, transparent: true })
  const page = `<body style="margin:0;background:transparent;color:#000"><div style="width:144px;height:144px">${svg
    .replace(/<rect[^>]*>/, '')
    .replace(/<g [^>]*>/, '<g fill="#000">')
    .replace(/viewBox="[^"]*"/, 'viewBox="40 40 1120 1120" width="144" height="144"')}</div></body>`
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`)
  await new Promise((r) => setTimeout(r, 400))
  const shot = await win.webContents.capturePage()
  for (const [name, size] of [
    ['trayTemplate.png', 18],
    ['trayTemplate@2x.png', 36],
  ])
    writeFileSync(
      join(__dirname, '../build', name),
      shot.resize({ width: size, height: size, quality: 'best' }).toPNG(),
    )
  app.quit()
})
