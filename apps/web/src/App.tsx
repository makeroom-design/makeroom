import { useEffect, useState } from 'react'
import { ChooseFolder } from './ChooseFolder'
import { WORKER } from './core/backend'
import { Editor } from './editor/Editor'
import { Home } from './home/Home'
import { initFolder, useFolder } from './local/folder'
import { Offline } from './Offline'
import { designPath, go, useRoute } from './router'
import { sync } from './sync'

/**
 * An agent made or opened another design while the person is busy in this one. Their window stays where
 * it is, and this note lets them go and look when they want to.
 */
function AgentOffer({ current }: { current: string | null }) {
  const [file, setFile] = useState<string | null>(null)
  useEffect(
    () =>
      sync.on((m) => {
        if (m.t === 'offer' && m.file && !WORKER) setFile(m.file)
      }),
    [],
  )
  useEffect(() => {
    if (!file) return
    const t = setTimeout(() => setFile(null), 15_000)
    return () => clearTimeout(t)
  }, [file])
  if (!file || file === current) return null
  return (
    <div className="agent-offer" role="status">
      <span>
        Your agent is working in <strong>{file}</strong>.
      </span>
      <button
        type="button"
        className="link"
        onClick={() => {
          setFile(null)
          go(designPath(file))
        }}
      >
        Open it
      </button>
      <button type="button" className="link quiet" onClick={() => setFile(null)}>
        Not now
      </button>
    </div>
  )
}

export function App() {
  const route = useRoute()
  const folder = useFolder()
  useEffect(() => {
    void initFolder()
  }, [])
  const ready = folder.status === 'ready'
  useEffect(() => {
    if (!ready) return
    return sync.on((m) => {
      // An agent opened a design: follow it.
      if (m.t === 'navigate' && m.file && !WORKER) go(designPath(m.file))
    })
  }, [ready])
  // In the browser, designs live in a folder the person picks, so nothing opens until there is one.
  if (folder.status !== 'ready') return <ChooseFolder state={folder} />
  return (
    <>
      {folder.kind === 'app' && <Offline />}
      <AgentOffer current={route.page === 'design' ? route.name : null} />
      {route.page === 'design' ? <Editor key={route.name} name={route.name} /> : <Home />}
    </>
  )
}
