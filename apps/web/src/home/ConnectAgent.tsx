import { Check, ChevronDown, Copy, Plug } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Info } from '../api'
import { Dropdown } from '../Dropdown'
import { AgentIcon } from '../editor/Who'
import { AgentLogo } from './AgentLogo'

type Tab = 'claude-code' | 'cursor' | 'other'

const TABS: { id: Tab; label: string }[] = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'other', label: 'Other' },
]

const PROMPT =
  'Read MAKEROOM.md, then draw a 2BHK apartment in a new .makeroom file. Check your work in the checks folder.'

/** Agents draw by editing the files in the picked folder. This tells the person how to point one at it. */
export function ConnectAgent({
  info,
  agents,
  setAgents,
}: {
  info: Info | null
  agents: AgentRow[]
  setAgents: (a: AgentRow[]) => void
}) {
  const [tab, setTab] = useState<Tab>('claude-code')
  const [copied, setCopied] = useState(false)
  const folder = info?.dir ?? 'your Make Room'
  if (info?.kind === 'app') return <ConnectOverMcp info={info} agents={agents} setAgents={setAgents} />
  if (info?.kind === 'browser')
    return (
      <div className="connect" id="connect">
        <div className="connect-head">
          <h2>Draw with an agent</h2>
        </div>
        <p className="muted lead-sm">
          Agents can’t reach designs saved inside the browser. Open Make Room in Chrome or Edge and choose a
          folder, and any agent that edits files can draw in it.
        </p>
      </div>
    )
  const how: Record<Tab, string> = {
    'claude-code': `In a terminal, go to the ${folder} folder and run claude. Then ask it:`,
    cursor: `Open the ${folder} folder in Cursor. Then ask its agent:`,
    other: `Start any agent that can edit files in the ${folder} folder. Then ask it:`,
  }
  return (
    <div className="connect" id="connect">
      <div className="connect-head">
        <h2>Draw with an agent</h2>
        <div className="tabs">
          {TABS.map((t) => (
            <button
              type="button"
              key={t.id}
              className={t.id === tab ? 'on' : ''}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <p className="muted lead-sm">
        Agents draw by editing the files in your folder, and you watch it happen here. Make Room put a guide
        there for them. {how[tab]}
      </p>
      <div className="code">
        <pre>{PROMPT}</pre>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(PROMPT)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

export interface AgentRow {
  id: string
  label: string
  installed: boolean
  connected: boolean
}

async function connectCall(agent?: string): Promise<{ url: string; agents: AgentRow[] }> {
  const res = await fetch('/api/connect', {
    method: agent ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    body: agent ? JSON.stringify({ agent }) : undefined,
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not connect')
  return data
}

/** In the desktop app agents connect to Make Room over MCP at a local address and draw in it directly. */
export function AgentRows({
  info,
  agents,
  setAgents,
}: {
  info: Info
  agents: AgentRow[]
  setAgents: (a: AgentRow[]) => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const http = info.mcp?.http ?? `${location.origin}/mcp`

  const connect = async (id: string) => {
    setBusy(id)
    setError(null)
    try {
      setAgents((await connectCall(id)).agents)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(null)
  }

  return (
    <>
      <div className="agent-rows">
        {agents.map((a) => (
          <div className="agent-row" key={a.id}>
            <AgentLogo id={a.id} />
            <span className="agent-name">{a.label}</span>
            {a.connected ? (
              <span className="agent-ok">
                <Check size={14} strokeWidth={2.4} />
                Set up
              </span>
            ) : a.installed ? (
              <button
                type="button"
                className="btn primary sm"
                disabled={busy !== null}
                onClick={() => connect(a.id)}
              >
                {busy === a.id ? 'Connecting…' : 'Connect'}
              </button>
            ) : (
              <span className="muted">Not installed</span>
            )}
          </div>
        ))}
        <div className="agent-row">
          <Plug size={18} className="muted" />
          <span className="agent-name">Any other agent</span>
          <code>{http}</code>
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              void navigator.clipboard.writeText(http)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      {error && <p className="error-line">{error}</p>}
    </>
  )
}

function ConnectOverMcp(props: { info: Info; agents: AgentRow[]; setAgents: (a: AgentRow[]) => void }) {
  return (
    <div className="connect" id="connect">
      <div className="connect-head">
        <h2>Connect an agent</h2>
      </div>
      <p className="muted lead-sm">
        Your agent draws in Make Room while you watch. Make Room has to be open.
      </p>
      <AgentRows {...props} />
      <p className="muted agent-note">
        Connect adds Make Room’s address to that agent’s settings on this computer.
      </p>
    </div>
  )
}

/** Which agents are on this computer and which already have Make Room. Only the desktop app can tell. */
export function useAgents(info: Info | null): [AgentRow[], (a: AgentRow[]) => void] {
  const [agents, setAgents] = useState<AgentRow[]>([])
  const app = info?.kind === 'app'
  useEffect(() => {
    if (!app) return
    connectCall()
      .then((r) => setAgents(r.agents))
      .catch(() => {})
  }, [app])
  return [agents, setAgents]
}

/** The agent control in Home's top bar: says which agents are set up, and opens the panel to connect one. */
export function AgentMenu({
  info,
  agents,
  setAgents,
}: {
  info: Info | null
  agents: AgentRow[]
  setAgents: (a: AgentRow[]) => void
}) {
  const [open, setOpen] = useState(false)
  const app = info?.kind === 'app'

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('click', close)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', key)
    }
  }, [open])

  if (!info) return null
  const on = agents.filter((a) => a.connected)
  const label = !app
    ? 'Draw with an agent'
    : on.length === 0
      ? 'Connect an agent'
      : on.length === 1
        ? // Set up, not running: Make Room is in the agent's settings, whether or not the agent is open.
          `${on[0].label} is set up`
        : `${on.length} agents set up`
  return (
    <div className="agent-menu" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`agent-pill${on.length ? ' on' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {on.length ? (
          <span className="agent-pill-logos">
            {on.map((a) => (
              <AgentLogo key={a.id} id={a.id} size={16} />
            ))}
          </span>
        ) : (
          <span className="agent-pill-icon">
            <AgentIcon size={13} />
          </span>
        )}
        {label}
        <ChevronDown size={14} />
      </button>
      {open && (
        <Dropdown className="agent-pop">
          <ConnectAgent info={info} agents={agents} setAgents={setAgents} />
        </Dropdown>
      )}
    </div>
  )
}
