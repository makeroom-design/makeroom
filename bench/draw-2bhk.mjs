// Acts as an agent: draws a generic 2BHK apartment over MCP. Its markup becomes the 2BHK template.
//   node bench/draw-2bhk.mjs     (Make Room must be running)

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const client = new Client({ name: 'claude-code', version: '1' })
await client.connect(
  new StreamableHTTPClientTransport(new URL(`http://localhost:${process.env.MAKEROOM_PORT ?? 4646}/mcp`)),
)
const call = async (name, args) => {
  const res = await client.callTool({ name, arguments: args })
  const text = res.content.find((c) => c.type === 'text')?.text
  if (res.isError) throw new Error(`${name}: ${text}`)
  return text ? JSON.parse(text) : undefined
}

const { file } = await call('create_file', { name: '2BHK apartment' })

await call('create', {
  file,
  markup: `
<makeroom-room id="master" name="Master bedroom" x="0" y="0" width="13ft" depth="12ft"></makeroom-room>
<makeroom-room id="bath1" name="Bath" x="13ft" y="0" width="6ft" depth="7ft" floor="tile-grey"></makeroom-room>
<makeroom-room id="bed2" name="Bedroom 2" x="19ft" y="0" width="12ft" depth="12ft"></makeroom-room>
<makeroom-room id="passage" name="Passage" x="13ft" y="7ft" width="6ft" depth="5ft" label="false"></makeroom-room>
<makeroom-room id="living" name="Living and dining" x="0" y="12ft" width="18ft" depth="14ft"></makeroom-room>
<makeroom-room id="kitchen" name="Kitchen" x="18ft" y="12ft" width="13ft" depth="9ft" floor="tile-vitrified"></makeroom-room>
<makeroom-room id="bath2" name="Bath 2" x="18ft" y="21ft" width="6ft" depth="5ft" floor="tile-grey"></makeroom-room>
<makeroom-room id="balcony" name="Balcony" x="24ft" y="21ft" width="7ft" depth="5ft" floor="tile-terracotta"></makeroom-room>
<makeroom-group id="walls" name="Walls">
  <makeroom-wall x1="0" y1="0" x2="31ft" y2="0" thickness="9in">
    <makeroom-window offset="3ft" width="6ft"></makeroom-window>
    <makeroom-window offset="14.5ft" width="2.5ft" sill="5.5ft" height="1.5ft"></makeroom-window>
    <makeroom-window offset="22ft" width="6ft"></makeroom-window>
  </makeroom-wall>
  <makeroom-wall x1="31ft" y1="0" x2="31ft" y2="26ft" thickness="9in">
    <makeroom-window offset="14ft" width="5ft"></makeroom-window>
  </makeroom-wall>
  <makeroom-wall x1="31ft" y1="26ft" x2="0" y2="26ft" thickness="9in">
    <makeroom-railing-gap></makeroom-railing-gap>
  </makeroom-wall>
  <makeroom-wall x1="0" y1="26ft" x2="0" y2="0" thickness="9in">
    <makeroom-window offset="5ft" width="6ft"></makeroom-window>
  </makeroom-wall>
  <makeroom-wall x1="13ft" y1="0" x2="13ft" y2="12ft"></makeroom-wall>
  <makeroom-wall x1="13ft" y1="7ft" x2="19ft" y2="7ft"><makeroom-door name="Bath door" offset="1.5ft" width="2.5ft"></makeroom-door></makeroom-wall>
  <makeroom-wall x1="19ft" y1="0" x2="19ft" y2="12ft"><makeroom-door name="Bedroom 2 door" offset="8ft" width="3ft" hinge="right"></makeroom-door></makeroom-wall>
  <makeroom-wall x1="0" y1="12ft" x2="13ft" y2="12ft"><makeroom-door name="Master door" offset="9.25ft" width="3ft" swing="out" hinge="right"></makeroom-door></makeroom-wall>
  <makeroom-wall x1="19ft" y1="12ft" x2="31ft" y2="12ft"></makeroom-wall>
  <makeroom-wall x1="18ft" y1="12ft" x2="18ft" y2="26ft"><makeroom-opening offset="1ft" width="5ft"></makeroom-opening></makeroom-wall>
  <makeroom-wall x1="18ft" y1="21ft" x2="31ft" y2="21ft">
    <makeroom-door name="Bath 2 door" offset="1ft" width="2.5ft"></makeroom-door>
    <makeroom-window name="Balcony door" offset="8ft" width="3ft" sill="0" height="7ft"></makeroom-window>
  </makeroom-wall>
  <makeroom-wall x1="24ft" y1="21ft" x2="24ft" y2="26ft"></makeroom-wall>
</makeroom-group>`.replace(
    '<makeroom-railing-gap></makeroom-railing-gap>',
    '<makeroom-door name="Main door" offset="26ft" width="3.5ft" material="teak"></makeroom-door>',
  ),
})

// Walls sit on the room edges, so keep pieces half a wall (2¼ in inside, 4½ in outside) off each edge.
const rooms = {
  master: `<makeroom-bed x="6.5ft" y="4.01ft" size="queen"></makeroom-bed>
    <makeroom-side-table x="2.4ft" y="1.18ft"></makeroom-side-table>
    <makeroom-side-table x="10.6ft" y="1.18ft"></makeroom-side-table>
    <makeroom-wardrobe x="1.43ft" y="8.6ft" rotate="270" width="5ft"></makeroom-wardrobe>`,
  bed2: `<makeroom-bed x="6ft" y="3.8ft" size="double"></makeroom-bed>
    <makeroom-wardrobe x="10.57ft" y="8ft" rotate="90" width="5ft"></makeroom-wardrobe>
    <makeroom-desk x="10ft" y="1.43ft" width="3ft"></makeroom-desk>`,
  living: `<makeroom-rug x="4.6ft" y="6ft" width="5ft" depth="7ft"></makeroom-rug>
    <makeroom-sofa x="1.9ft" y="6ft" rotate="270" seats="3"></makeroom-sofa>
    <makeroom-coffee-table x="5ft" y="6ft" rotate="90" width="3.5ft"></makeroom-coffee-table>
    <makeroom-tv-unit x="9.5ft" y="6ft" rotate="90" width="5ft" tv="55"></makeroom-tv-unit>
    <makeroom-dining-table x="14ft" y="10ft" seats="4" rotate="90"></makeroom-dining-table>
    <makeroom-plant x="16.9ft" y="12.85ft" size="medium"></makeroom-plant>`,
  kitchen: `<makeroom-counter x="7.35ft" y="1.22ft" length="10.5ft"></makeroom-counter>
    <makeroom-hob x="5ft" y="1.22ft"></makeroom-hob>
    <makeroom-sink x="10ft" y="1.22ft"></makeroom-sink>
    <makeroom-fridge x="11.4ft" y="7.2ft" rotate="90"></makeroom-fridge>`,
  bath1: `<makeroom-toilet x="1.2ft" y="1.49ft"></makeroom-toilet>
    <makeroom-shower x="4.28ft" y="1.9ft"></makeroom-shower>
    <makeroom-basin x="5.03ft" y="4.8ft" rotate="90"></makeroom-basin>`,
  bath2: `<makeroom-toilet x="4.9ft" y="3.51ft" rotate="180"></makeroom-toilet>
    <makeroom-basin x="0.97ft" y="3.65ft" rotate="270"></makeroom-basin>`,
  balcony: `<makeroom-washer x="1.25ft" y="3.6ft" rotate="180"></makeroom-washer>
    <makeroom-plant x="5.88ft" y="3.88ft" size="medium"></makeroom-plant>`,
}
for (const [parent, markup] of Object.entries(rooms)) await call('create', { file, parent, markup })

const { problems } = await call('check', { file })
console.log(`${file}: ${problems.length} problems`)
for (const p of problems) console.log(`  - ${p.message}`)
await client.close()
