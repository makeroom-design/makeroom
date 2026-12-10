// What Make Room writes into the folder for agents: a guide to the file format (MAKEROOM.md) and, for each design,
// check results and pictures in checks/. Agents draw by editing .makeroom files; these files are how they see.

import {
  describeType,
  formatArea,
  formatLength,
  type Problem,
  type Registry,
  type Scene,
} from '@makeroom/engine'

/** Bump when the guide's fixed text changes, so folders get the new one. */
const GUIDE_VERSION = 1

const INTRO = `# Make Room

This folder holds Make Room designs. Make Room is a 3D design app (homes first, anything else too) open in the
person's browser. It reads and writes the files here, so you draw by editing them.

## How to work

1. A design is one \`Name.makeroom\` file in this folder. Create a new file or edit an existing one.
2. Make Room notices the change in about a second and redraws. The person watches it happen.
3. Read \`checks/Name.md\` after each change. It lists what Make Room found wrong (overlaps, parts outside
   their room, blocked doors, tight walkways) or the markup error and its line.
4. Look at \`checks/Name.png\` (3D) and \`checks/Name plan.png\` (plan with room names) to see your work.
5. Fix what the checks flag, then tell the person what you drew.

The checks and pictures only update while Make Room is open in the browser. The person may edit the same
file by hand, so read it again before a big change. Write the whole file in one go; don't leave it half
written between steps. Don't edit anything in \`checks/\`, \`exports/\` or \`assets/\`.

## The file format

A .makeroom file is web-style markup. The tag is the part type, nesting is attachment, attributes are settings:

\`\`\`html
<makeroom-design units="ft" ceiling="10ft">
  <makeroom-room id="kitchen" name="Kitchen" x="20ft" y="0" width="11ft" depth="10ft">
    <makeroom-counter x="5ft" y="1ft" length="10ft"></makeroom-counter>
  </makeroom-room>
  <makeroom-wall id="w1" x1="0" y1="0" x2="44ft" y2="0">
    <makeroom-window offset="5ft" width="8ft"></makeroom-window>
  </makeroom-wall>
</makeroom-design>
\`\`\`

- Every element needs a closing tag. Ids are optional; give one to anything you'll refer to later.
- Plan coordinates: x goes right, y goes down the plan, z goes up.
- Lengths take units: \`12ft\`, \`6ft 9in\`, \`1.8m\`, \`450mm\`. A bare number uses the design's units.
- Rooms: x, y is the top-left corner. Parts inside a room are placed from that corner.
- Walls run from (x1, y1) to (x2, y2) along their centerline. Doors, windows and openings go inside a
  wall, with \`offset\` = distance from the wall's start.
- Furniture and other parts: x, y is the center of the footprint, \`rotate\` is degrees clockwise. At
  rotate 0 the back of the part faces up the plan (toward smaller y). A sofa against the top wall needs
  rotate 0, against the bottom wall rotate 180.
- Walls sit on room edges, so keep furniture half a wall thickness off each edge.
- A part nested inside another part moves with it and counts as attached (books on a shelf).

A good order: rooms and walls first, then doors and windows, then furniture.

## Making your own parts

If a part you need isn't listed below, define one at the top of the design with a recipe of boxes,
cylinders and extrusions. Boxes use their back-left-bottom corner at x, y, z and size w, d, h. Formulas
can use the settings, units and \`i\` (inside repeat). Shapes: \`box\`, \`cylinder\` (x, y center, r or
diameter, h), \`extrude\` (points="x,y; x,y; …", h), \`cut\` (subtracts a box), \`group\` (moves its
children). Any shape can have \`repeat="n"\` and \`if="expr"\`.

\`\`\`html
<makeroom-type name="bunk-bed" label="Bunk bed" group="Bedroom" walkway="true">
  <makeroom-setting name="width" kind="length" default="3ft 3in"></makeroom-setting>
  <makeroom-setting name="material" kind="material" default="oak"></makeroom-setting>
  <makeroom-box repeat="2" x="0" y="0" z="1ft + i * 3ft" w="width" d="6ft 6in" h="8in" material="material"></makeroom-box>
  <makeroom-box repeat="4" x="(i % 2) * (width - 3in)" y="floor(i / 2) * (6ft 3in)" z="0" w="3in" d="3in" h="5ft 6in" material="material"></makeroom-box>
</makeroom-type>
<makeroom-bunk-bed x="6ft" y="4ft"></makeroom-bunk-bed>
\`\`\`
`

function settingText(s: Record<string, unknown>): string {
  let out = String(s.name)
  if (s.default !== undefined && s.default !== '') out += `="${s.default}"`
  const notes = [String(s.kind)]
  if (Array.isArray(s.options)) notes.push(s.options.join(' | '))
  if (s.help) notes.push(String(s.help))
  return `${out} (${notes.join('; ')})`
}

const PLACEMENT: Record<string, string> = {
  center: 'x, y = center',
  room: 'x, y = top-left corner',
  wall: 'x1, y1 to x2, y2',
  'in-wall': 'inside a wall, by offset',
  root: 'the design itself',
}

export function guideText(registry: Registry): string {
  const groups = new Map<string, string[]>()
  for (const t of registry.types.values()) {
    if (t.type === 'design') continue
    const d = describeType(t, registry, 'ft') as {
      tag: string
      label: string
      placement: string
      description?: string
      settings: Record<string, unknown>[]
    }
    const lines = [
      `- \`<${d.tag}>\` ${d.label}. Placed by ${PLACEMENT[d.placement] ?? d.placement}.${d.description ? ` ${d.description}` : ''}`,
      ...d.settings.map((s) => `  - ${settingText(s)}`),
    ]
    groups.set(t.group, [...(groups.get(t.group) ?? []), lines.join('\n')])
  }
  const parts = [...groups].map(([group, items]) => `### ${group}\n\n${items.join('\n')}`).join('\n\n')
  const materials = [...registry.materials.values()].map((m) => `\`${m.name}\``).join(', ')
  return `<!-- Make Room guide v${GUIDE_VERSION}. Make Room rewrites this file; your changes to it won't stay. -->
${INTRO}
## Parts

Defaults are shown in feet; any unit works.

${parts}

## Materials

Any material setting takes one of these names or a hex color like \`#A98B67\`.

${materials}
`
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The check report for one design, as an agent reads it. */
export function checksText(
  name: string,
  result: { error: string } | { scene: Scene; problems: Problem[] },
  pictures: boolean,
): string {
  const head = `# Checks for ${name}.makeroom\n\nMake Room rewrites this file about a second after the design changes.\n`
  if ('error' in result)
    return `${head}\n## Status: markup error\n\nMake Room can't read the file, so it shows the last good version.\n\n    ${result.error}\n\nFix the file and this report updates.\n`
  const { scene, problems } = result
  const u = scene.units
  const status = problems.length ? plural(problems.length, 'problem') : 'no problems'
  const list = problems.length
    ? problems.map((p) => `- ${p.level}, ${p.kind}: ${p.message} (ids: ${p.ids.join(', ')})`).join('\n')
    : 'Nothing to fix.'
  const rooms = scene.rooms
    .map(
      (r) =>
        `- ${r.name} (${r.id}): ${formatLength(r.w, u)} × ${formatLength(r.d, u)}, ${formatArea(r.area, u)}`,
    )
    .join('\n')
  const errors = scene.errors.length
    ? `\n## Parts Make Room couldn't build\n\n${scene.errors.map((e) => `- ${e.id}: ${e.message}`).join('\n')}\n`
    : ''
  const pics = pictures
    ? `\n## Pictures\n\n- \`checks/${name}.png\`: 3D view\n- \`checks/${name} plan.png\`: plan with room names\n`
    : ''
  return `${head}
## Status: ${status}

${list}
${errors}
## What Make Room sees

- Units ${u}, ceiling ${formatLength(scene.ceiling, u)}
- ${plural(scene.rooms.length, 'room')}, ${plural(scene.walls.length, 'wall')}, ${plural(scene.parts.size, 'part')}
- Overall ${formatLength(scene.bounds.w, u)} × ${formatLength(scene.bounds.d, u)}
${rooms ? `\n### Rooms\n\n${rooms}\n` : ''}${pics}`
}
