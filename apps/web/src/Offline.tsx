import { useEffect, useState } from 'react'
import { sync } from './sync'

/** Shows when the local core stops answering, and goes away when it comes back. */
export function Offline() {
  const [down, setDown] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    // Brief drops (a server restart) don't need a banner. Each failed retry reports the drop again,
    // so only the first one starts the wait.
    const off = sync.on((m) => {
      if (m.t !== 'connection') return
      if (!m.connected) {
        timer ??= setTimeout(() => setDown(true), 1500)
        return
      }
      clearTimeout(timer)
      timer = undefined
      setDown(false)
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [])
  if (!down) return null
  return (
    <div className="offline">
      <strong>Make Room stopped responding.</strong> Your designs are saved. Reconnecting…
    </div>
  )
}
