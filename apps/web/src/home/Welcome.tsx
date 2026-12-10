import { Bot, FolderOpen, PanelTop } from 'lucide-react'
import type { Info } from '../api'
import { Logo } from '../Logo'
import { type AgentRow, AgentRows } from './ConnectAgent'

const KEY = 'makeroom.welcomed'

export function welcomed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return true
  }
}

/**
 * The first thing the desktop app shows, once: what Make Room is, where designs are kept, how an agent gets
 * in, and that Make Room keeps running in the menu bar. One screen, then out of the way.
 */
export function Welcome({
  info,
  agents,
  setAgents,
  onDone,
}: {
  info: Info
  agents: AgentRow[]
  setAgents: (a: AgentRow[]) => void
  onDone: () => void
}) {
  const done = () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {}
    onDone()
  }
  return (
    <div className="scrim welcome-scrim">
      <div className="welcome" role="dialog" aria-label="Welcome to Make Room">
        <div className="welcome-mark">
          <Logo size={30} />
        </div>
        <h1>Welcome to Make Room</h1>
        <p className="muted lead">The 3D canvas you and your AI agents draw in.</p>

        <div className="welcome-point">
          <FolderOpen size={18} />
          <div>
            <strong>Your designs are files on this computer</strong>
            <span className="muted">
              Each design is a .makeroom file in {info.displayDir}. You don’t sign up, and Make Room sends
              your designs nowhere.
            </span>
          </div>
        </div>

        <div className="welcome-point">
          <Bot size={18} />
          <div>
            <strong>Connect an agent, and it draws here while you watch</strong>
            <span className="muted">
              Connect adds Make Room’s address to that agent’s settings on this computer. You can do this
              later from the top right of Home.
            </span>
            <AgentRows info={info} agents={agents} setAgents={setAgents} />
          </div>
        </div>

        <div className="welcome-point">
          <PanelTop size={18} />
          <div>
            <strong>Make Room stays in the menu bar</strong>
            <span className="muted">
              Closing this window leaves Make Room running, so your agent can still draw. To stop it, choose
              Quit Make Room from its menu bar icon.
            </span>
          </div>
        </div>

        <button type="button" className="btn primary welcome-go" onClick={done}>
          Start designing
        </button>
      </div>
    </div>
  )
}
