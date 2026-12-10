import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const c = new Client({ name: 'claude-code', version: '1' })
await c.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4646/mcp')))
const r = await c.callTool({
  name: 'create',
  arguments: {
    file: '2BHK apartment',
    parent: 'balcony',
    markup:
      '<makeroom-armchair x="4ft" y="1.8ft" rotate="180" width="2ft 6in" depth="2ft 6in"></makeroom-armchair>',
  },
})
console.log(r.content[0].text.slice(0, 400))
await c.close()
