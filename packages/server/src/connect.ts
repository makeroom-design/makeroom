// One-click setup: add Make Room's MCP address to an agent's own settings on this computer, so the person
// doesn't have to paste a command. Only runs when the person clicks Connect for that agent.

import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'

export type AgentId = 'claude-code' | 'codex' | 'cursor'

export interface AgentStatus {
  id: AgentId
  label: string
  /** Found on this computer. */
  installed: boolean
  /** Already set up to reach Make Room at this address. */
  connected: boolean
}

export class ConnectError extends Error {}

const home = () => process.env.MAKEROOM_HOME ?? homedir()

async function readJson(path: string): Promise<Record<string, any> | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

/** Folders where Node version managers keep the commands of each Node they installed. */
function nodeBins(): string[] {
  const root = join(home(), '.nvm/versions/node')
  try {
    return readdirSync(root).map((v) => join(root, v, 'bin'))
  } catch {
    return []
  }
}

/** Apps started from the Dock get a short PATH, so also look where the agents' installers put them. */
function commandDirs(): string[] {
  return [
    ...(process.env.PATH ?? '').split(delimiter),
    join(home(), '.local/bin'),
    join(home(), '.claude/local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    ...nodeBins(),
  ].filter(Boolean)
}

function findCommand(name: string): string | null {
  for (const dir of commandDirs()) if (existsSync(join(dir, name))) return join(dir, name)
  return null
}
const findClaude = () => findCommand('claude')

/** The name agents know this app by in their settings, and the one it had when it was called Make Room. */
const NAME = 'make-room'
const OLD_NAME = 'shape'

const codexHome = () =>
  process.env.MAKEROOM_HOME ? join(home(), '.codex') : (process.env.CODEX_HOME ?? join(home(), '.codex'))

/** The address Codex has for Make Room, read from the [mcp_servers.make-room] part of its settings. */
async function codexUrl(): Promise<string | null> {
  let text: string
  try {
    text = await readFile(join(codexHome(), 'config.toml'), 'utf8')
  } catch {
    return null
  }
  const part = /^\[mcp_servers\.make-room\][^\n]*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(text)?.[1]
  return (part && /^\s*url\s*=\s*["']([^"']+)["']/m.exec(part)?.[1]) ?? null
}

const cursorConfig = () => join(home(), '.cursor', 'mcp.json')
/**
 * Is Cursor on this computer? A bare ~/.cursor folder doesn't say so: other tools make one too. The
 * app itself, its settings, or an MCP file of its own does.
 */
const cursorInstalled = () =>
  [
    ...(process.env.MAKEROOM_HOME ? [] : ['/Applications/Cursor.app']),
    join(home(), 'Applications', 'Cursor.app'),
    join(home(), 'Library', 'Application Support', 'Cursor'),
    cursorConfig(),
  ].some((path) => existsSync(path)) || findCommand('cursor') !== null

const pointsHere = (entry: any, url: string) => entry?.url === url

export async function agentStatus(url: string): Promise<AgentStatus[]> {
  const claude = await readJson(join(home(), '.claude.json'))
  const cursor = await readJson(cursorConfig())
  return [
    {
      id: 'claude-code',
      label: 'Claude Code',
      installed: findClaude() !== null,
      connected: pointsHere(claude?.mcpServers?.[NAME], url),
    },
    {
      id: 'codex',
      label: 'Codex',
      installed: findCommand('codex') !== null,
      connected: (await codexUrl()) === url,
    },
    {
      id: 'cursor',
      label: 'Cursor',
      installed: cursorInstalled(),
      connected: pointsHere(cursor?.mcpServers?.[NAME], url),
    },
  ]
}

function run(file: string, args: string[]): Promise<{ ok: boolean; text: string }> {
  // An npm CLI can use /usr/bin/env node even when we launch the CLI by its full path.
  const env = { ...process.env, PATH: [dirname(file), ...commandDirs()].join(delimiter) }
  return new Promise((done) =>
    execFile(file, args, { env, timeout: 20_000 }, (err, stdout, stderr) =>
      done({ ok: !err, text: `${stdout}${stderr}`.trim() }),
    ),
  )
}

/** Add Make Room to one agent. Replaces an older Make Room entry; leaves everything else in its settings alone. */
export async function connectAgent(id: AgentId, url: string): Promise<void> {
  if (id === 'claude-code') {
    const claude = findClaude()
    if (!claude) throw new ConnectError('Claude Code is not installed on this computer.')
    // Claude Code keeps its own settings; its command is the supported way to change them.
    for (const name of [OLD_NAME, NAME]) await run(claude, ['mcp', 'remove', '--scope', 'user', name])
    const added = await run(claude, ['mcp', 'add', '--transport', 'http', '--scope', 'user', NAME, url])
    if (!added.ok)
      throw new ConnectError(`Claude Code could not add Make Room: ${added.text || 'unknown error'}`)
    return
  }
  if (id === 'codex') {
    const codex = findCommand('codex')
    if (!codex) throw new ConnectError('Codex is not installed on this computer.')
    // Codex keeps its own settings; its command is the supported way to change them.
    for (const name of [OLD_NAME, NAME]) await run(codex, ['mcp', 'remove', name])
    const added = await run(codex, ['mcp', 'add', NAME, '--url', url])
    if (!added.ok) throw new ConnectError(`Codex could not add Make Room: ${added.text || 'unknown error'}`)
    return
  }
  if (id === 'cursor') {
    if (!cursorInstalled()) throw new ConnectError('Cursor is not installed on this computer.')
    const path = cursorConfig()
    let config: Record<string, any> = {}
    if (existsSync(path)) {
      const text = (await readFile(path, 'utf8')).trim()
      try {
        // An empty file and an empty {} are both fine to add to.
        if (text) config = JSON.parse(text)
      } catch {
        throw new ConnectError('Cursor’s MCP settings file could not be read, so Make Room left it alone.')
      }
      if (typeof config !== 'object' || config === null || Array.isArray(config))
        throw new ConnectError('Cursor’s MCP settings file could not be read, so Make Room left it alone.')
    }
    const { [OLD_NAME]: _old, ...others } = config.mcpServers ?? {}
    config.mcpServers = { ...others, [NAME]: { url } }
    await mkdir(join(home(), '.cursor'), { recursive: true })
    await writeFile(path, `${JSON.stringify(config, null, 2)}\n`)
    return
  }
  throw new ConnectError(`Make Room can't set up "${id}" for you.`)
}
