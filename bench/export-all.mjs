// Exports a design in every format through the agent tools. Make Room must be running with a tab open.
//   node bench/export-all.mjs "3 bedroom flat"
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const file = process.argv[2] ?? '3 bedroom flat'
const c = new Client({ name: 'claude-code', version: '1' })
await c.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4646/mcp')))
await c.callTool({ name: 'open_file', arguments: { file } })
await new Promise((r) => setTimeout(r, 1500))
for (const format of ['viewer', 'png', 'pdf', 'csv', 'glb', 'template']) {
  const t0 = Date.now()
  const r = await c.callTool({
    name: 'export',
    arguments: { file, format, template_name: `${file} template` },
  })
  console.log(
    format,
    `${Date.now() - t0} ms`,
    r.isError ? 'ERROR' : '',
    r.content[0].text.replace(/\s+/g, ' ').slice(0, 220),
  )
}
await c.close()
