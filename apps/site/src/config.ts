/** The site's own address, with no slash at the end. Empty until a domain is chosen: pages then carry no canonical link. */
export const SITE_URL = ''

/** Where the source code is. */
export const REPO_URL = 'https://github.com/makeroom-design/makeroom'

/** Where the Download buttons point: the newest release, which has the .dmg. */
export const DOWNLOAD_URL = `${REPO_URL}/releases/latest`

export const CONTACT = 'hello@makeroom.design'

export const OWNER = 'Syed Fazle Rahman'

/** The agents Make Room sets up from its Home screen, as packages/server/src/connect.ts lists them. */
export const AGENTS = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'codex', label: 'Codex' },
] as const

export type AgentId = (typeof AGENTS)[number]['id']
