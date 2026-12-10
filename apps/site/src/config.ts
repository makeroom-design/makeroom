/** The site's own address, with no slash at the end. Empty until a domain is chosen: pages then carry no canonical link. */
export const SITE_URL = ''

/** Where the Download buttons point. A placeholder until the build has a public home. */
export const DOWNLOAD_URL = '#download'

export const OWNER = 'Syed Fazle Rahman'

/** The agents Make Room sets up from its Home screen, as packages/server/src/connect.ts lists them. */
export const AGENTS = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'codex', label: 'Codex' },
] as const

export type AgentId = (typeof AGENTS)[number]['id']
