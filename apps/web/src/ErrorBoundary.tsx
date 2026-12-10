import { Component, type ReactNode } from 'react'

/** If the app itself breaks, say so plainly and offer a way back. The design on disk is safe. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="crash">
        <h1>Something broke in Make Room</h1>
        <p className="muted">Your designs are safe: every change is already saved to its file.</p>
        <code>{error.message}</code>
        <div className="crash-btns">
          <button type="button" className="btn primary" onClick={() => location.reload()}>
            Reload
          </button>
          <button type="button" className="btn" onClick={() => location.assign('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }
}
