// The MCP face of Make Room. The same tools serve stdio (makeroom mcp) and HTTP (/mcp).

import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { agentName, type ToolResult } from './tools.ts'

export const INSTRUCTIONS = `Make Room is a 3D design app on this computer. A person watches and edits the same design in their browser while you work.

How designs work
- A design is a .makeroom file of web-style markup. Tag = part type, nesting = attachment, attributes = settings:
  <makeroom-room id="kitchen" name="Kitchen" x="20ft" y="0" width="11ft" depth="10ft">
    <makeroom-counter x="5ft" y="1ft" length="10ft"></makeroom-counter>
  </makeroom-room>
  <makeroom-wall id="w1" x1="0" y1="0" x2="44ft" y2="0"><makeroom-window offset="5ft" width="8ft"></makeroom-window></makeroom-wall>
- Plan coordinates: x goes right, y goes down the plan, z goes up. Lengths take units: 12ft, 6ft 9in, 1.8m, 450mm. A bare number uses the design's units (feet or meters).
- Rooms: x, y is the top-left corner. Parts inside a room are placed from that corner.
- Walls run from (x1, y1) to (x2, y2) along their centerline. Doors, windows and openings go inside a wall with offset = distance from the wall start.
- Furniture and other parts: x, y is the center of the footprint, rotate is degrees clockwise. At rotate 0 the back of the part faces up the plan (toward smaller y), so a sofa against a top wall needs rotate 0, against a bottom wall rotate 180.

A good way to work
1. list_types once to see parts, settings and materials.
2. create_file (or open_file), then create rooms and walls in one batch, then doors and windows, then furniture.
3. Call check and screenshot to see your work, fix what they flag. screenshot with view walk shows a room from inside, at eye height.
4. The person may edit too. Read the file again (open_file or find) before big changes.
If a part you need isn't there, make one with define_type: a recipe of boxes, cylinders and extrusions with formulas.`

const file = z.string().describe('Design name, as list_files shows it')
const attrs = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))

interface PartInput {
  type: string
  id?: string
  parent?: string
  attrs?: Record<string, string | number | boolean | null>
  children?: PartInput[]
}

const part: z.ZodType<PartInput> = z.lazy(() =>
  z.object({
    type: z.string().describe('Part type, like room, wall, door, sofa'),
    id: z.string().optional().describe('Optional id. One is made for you if left out.'),
    parent: z.string().optional().describe('Put it inside this part (a room, wall or group)'),
    attrs: attrs.optional().describe('Settings, like { "x": "4ft", "width": "6ft", "seats": 4 }'),
    children: z.array(part).optional(),
  }),
)

function result(r: ToolResult) {
  const content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] = []
  if ('image' in r) content.push({ type: 'image', data: r.image, mimeType: 'image/png' })
  if (r.json !== undefined) content.push({ type: 'text', text: JSON.stringify(r.json, null, 1) })
  return { content }
}

export type Runner = (name: string, args: Record<string, unknown>, agent: string) => Promise<ToolResult>

export function buildMcpServer(run: Runner, version: string): McpServer {
  const server = new McpServer({ name: 'make-room', version }, { instructions: INSTRUCTIONS })
  const agent = () => agentName(server.server.getClientVersion()?.name)
  const tool = <S extends z.ZodRawShape>(
    name: string,
    title: string,
    description: string,
    shape: S,
    readOnly = false,
  ) =>
    server.registerTool(
      name,
      { title, description, inputSchema: shape, annotations: { readOnlyHint: readOnly } },
      (async (args: any) => {
        try {
          return result(await run(name, args, agent()))
        } catch (e) {
          return { content: [{ type: 'text' as const, text: (e as Error).message }], isError: true }
        }
      }) as any,
    )

  tool('list_files', 'List designs', 'List the designs in the Make Room folder, newest first.', {}, true)
  tool(
    'create_file',
    'Create a design',
    'Create a new design and show it in the Make Room tab. Returns the file name to use with every other tool.',
    {
      name: z.string().describe('Name for the design, like "Kitchen remodel"'),
      units: z.enum(['ft', 'm']).optional().describe('Feet and inches (default) or metric'),
      template: z
        .string()
        .optional()
        .describe(
          'Start from a template: blank, empty-room, studio, 1bhk, 2bhk, 3bhk, house, kitchen, bathroom, home-office, office, cafe, shop, bookshelf, wardrobe or deck',
        ),
    },
  )
  tool(
    'open_file',
    'Open a design',
    'Read a whole design: its markup, rooms, part count and any problems. Also shows it in the Make Room tab.',
    { file },
    true,
  )
  tool(
    'list_types',
    'List part types',
    'Every part you can create, with its tag, settings and defaults, plus the materials. Pass file to include parts defined in that design.',
    {
      file: file.optional(),
      group: z.string().optional().describe('Only this group, like Living or Kitchen'),
    },
    true,
  )
  tool(
    'define_type',
    'Define a part type',
    `Make a new part type for this design from a recipe. Boxes use their back-left-bottom corner at x, y, z and size w, d, h. Formulas can use settings, units and i (in repeat). Shapes: box, cylinder (x, y center, r or diameter, h), extrude (points="x,y; x,y; …", h), cut (subtracts a box), group (moves its children). Any shape can have repeat="n" and if="expr". Example:
<makeroom-type name="bunk-bed" label="Bunk bed" group="Bedroom" walkway="true">
  <makeroom-setting name="width" kind="length" default="3ft 3in"></makeroom-setting>
  <makeroom-setting name="material" kind="material" default="oak"></makeroom-setting>
  <makeroom-box repeat="2" x="0" y="0" z="1ft + i * 3ft" w="width" d="6ft 6in" h="8in" material="material"></makeroom-box>
  <makeroom-box repeat="4" x="(i % 2) * (width - 3in)" y="floor(i / 2) * (6ft 3in)" z="0" w="3in" d="3in" h="5ft 6in" material="material"></makeroom-box>
</makeroom-type>`,
    { file, markup: z.string().describe('One or more <makeroom-type> elements') },
  )
  tool(
    'create',
    'Add parts',
    'Add parts in one batch: rooms, walls, doors, furniture, anything. Give markup (preferred) or a parts list. Returns ids, where each part landed, its size, and any checks that fail.',
    {
      file,
      markup: z.string().optional().describe('One or more <makeroom-…> elements, nested as needed'),
      parts: z.array(part).optional(),
      parent: z.string().optional().describe('Put everything inside this part (a room, wall or group)'),
    },
  )
  tool(
    'update',
    'Change parts',
    'Change settings of parts in one batch. Set a value to null to go back to the default. Move a part into another with parent (null moves it to the top level).',
    {
      file,
      changes: z
        .array(
          z
            .object({
              id: z.string(),
              set: attrs.optional().describe('Settings to change, like { "x": "5ft", "rotate": 90 }'),
              parent: z.string().nullable().optional(),
              index: z.number().int().optional(),
            })
            // Settings go under set. A setting beside id would otherwise be dropped without a word.
            .strict(),
        )
        .describe('One entry per part'),
    },
  )
  tool('delete', 'Remove parts', 'Remove parts and everything inside them.', {
    file,
    ids: z.array(z.string()),
  })
  tool(
    'find',
    'Find parts',
    'Find parts by type, name or room. Returns each part’s id, room, center, size and attributes. Pass markup: true to get each part as markup.',
    {
      file,
      type: z.string().optional(),
      name: z.string().optional().describe('Part of the name or id'),
      room: z.string().optional().describe('Room id or name'),
      ids: z.array(z.string()).optional(),
      markup: z.boolean().optional(),
    },
    true,
  )
  tool(
    'measure',
    'Measure',
    'Size of one part (a room gives its area, a wall its length), or the gap between two parts.',
    {
      file,
      a: z.string().describe('Part id'),
      b: z.string().optional().describe('Second part id, for the gap between them'),
    },
    true,
  )
  tool(
    'check',
    'Check the design',
    'Find overlaps, parts outside their room or inside walls, doors that can’t open, walkways under 3 ft, and bad settings.',
    { file, ids: z.array(z.string()).optional().describe('Only problems that involve these parts') },
    true,
  )
  tool(
    'screenshot',
    'See the design',
    'A picture of the design as the person sees it. 3D, the floor plan, or walk: from inside at eye height, with ceilings and daylight, to judge how a room feels. For walk, say where to stand with room, or x and y, and where to look with toward. With none of them you stand in the biggest room. The answer says where you stood and which way you looked.',
    {
      file,
      view: z.enum(['3d', 'plan', 'walk']).optional(),
      room: z.string().optional().describe('Walk: the room to stand in, by id or name'),
      x: z.string().optional().describe('Walk: where to stand, like "8ft". Give x and y together.'),
      y: z.string().optional(),
      toward: z
        .string()
        .optional()
        .describe('Walk: what to face. north, east, south, west, or the id of a part or room.'),
      eye: z.string().optional().describe('Walk: eye height. Default 5ft 3in.'),
      angle: z
        .enum(['iso', 'front', 'back', 'left', 'right', 'top'])
        .optional()
        .describe('Camera for 3D. Default iso.'),
      width: z.number().int().optional(),
      height: z.number().int().optional(),
    },
    true,
  )
  tool(
    'import_plan',
    'Import a plan picture',
    'Put a picture under the design to trace, like a brochure floor plan. It sits at 0,0 and covers width (default 40 ft). Set its width so a known distance matches, then draw walls over it. You can also look at the picture yourself and draw from it.',
    {
      file,
      path: z.string().optional().describe('A PNG, JPEG, WebP or GIF on this computer'),
      data: z.string().optional().describe('Or the picture as base64'),
      width: z.string().optional().describe('Real width the picture covers, like "52ft"'),
    },
  )
  tool(
    'export',
    'Export',
    'Save the design for sharing, in the exports folder of the Make Room folder. viewer: one HTML file that opens on any device, with 3D, room names and the design inside. png: a 3D picture. pdf: the plan on one page. csv: every room and part with sizes. glb: a 3D model for other apps. template: start new designs from this one.',
    {
      file,
      format: z.enum(['viewer', 'png', 'pdf', 'csv', 'glb', 'template']),
      template_name: z.string().optional(),
    },
  )
  tool(
    'undo',
    'Undo',
    'Undo your own last change, or several. Only works while the person hasn’t changed the design on top of it.',
    {
      file,
      steps: z.number().int().optional(),
    },
  )
  return server
}

/** Streamable HTTP endpoint at /mcp, one MCP session per agent connection. */
export function mcpHttpHandler(run: Runner, version: string) {
  const sessions = new Map<string, StreamableHTTPServerTransport>()
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (!req.url?.startsWith('/mcp')) return false
    const id = req.headers['mcp-session-id'] as string | undefined
    let transport = id ? sessions.get(id) : undefined
    if (id && !transport) {
      // A session from before Make Room restarted. 404 is how an agent learns to start a new one.
      res
        .writeHead(404, { 'content-type': 'application/json' })
        .end(
          JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'Session not found' }, id: null }),
        )
      return true
    }
    if (!transport) {
      if (req.method !== 'POST') {
        res.writeHead(400).end('Start an MCP session with a POST')
        return true
      }
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, transport!)
        },
      })
      transport.onclose = () => {
        if (transport?.sessionId) sessions.delete(transport.sessionId)
      }
      await buildMcpServer(run, version).connect(transport)
    }
    await transport.handleRequest(req, res)
    return true
  }
}
