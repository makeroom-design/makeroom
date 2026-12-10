// `makeroom mcp`: an agent talks to this process over stdio, and it forwards every tool call to the
// running Make Room server, starting one if needed. Nothing goes to stdout except MCP messages.

import { spawn } from 'node:child_process'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { buildMcpServer } from './mcp.ts'
import { VERSION } from './server.ts'
import type { ToolResult } from './tools.ts'

async function alive(base: string): Promise<boolean> {
  try {
    const res = await fetch(`${base}/api/info`, { signal: AbortSignal.timeout(800) })
    return res.ok
  } catch {
    return false
  }
}

async function ensureServer(port: number, dir: string): Promise<string> {
  const base = `http://127.0.0.1:${port}`
  if (await alive(base)) return base
  const child = spawn(
    process.execPath,
    [...process.execArgv, process.argv[1], '--port', String(port), '--dir', dir],
    {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env },
    },
  )
  child.unref()
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200))
    if (await alive(base)) return base
  }
  throw new Error(`Could not start Make Room on port ${port}`)
}

export async function runStdio({ port, dir }: { port: number; dir: string }): Promise<void> {
  let base: string | undefined
  const run = async (name: string, args: Record<string, unknown>, agent: string): Promise<ToolResult> => {
    base ??= await ensureServer(port, dir)
    const res = await fetch(`${base}/api/tools/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-makeroom-agent': agent },
      body: JSON.stringify(args ?? {}),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error ?? `Make Room answered ${res.status}`)
    return data as ToolResult
  }
  const server = buildMcpServer(run, VERSION)
  await server.connect(new StdioServerTransport())
  // Start Make Room early so the first tool call is fast and the person sees the app.
  ensureServer(port, dir)
    .then((b) => {
      base = b
    })
    .catch((e) => console.error(e.message))
}
