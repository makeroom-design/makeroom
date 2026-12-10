import { FolderOpen, Rotate3d } from 'lucide-react'
import { Logo } from './Logo'
import { chooseFolder, type FolderState, keepInBrowser, reopenFolder } from './local/folder'
import { SamplePreview } from './SamplePreview'

/** The first screen: pick the folder designs are saved in. Nothing else works until there is one. */
export function ChooseFolder({ state }: { state: Exclude<FolderState, { status: 'ready' }> }) {
  return (
    <div className="choose">
      <header className="home-bar">
        <div className="brand">
          <Logo />
          <span>Make Room</span>
        </div>
      </header>
      {state.status === 'loading' ? null : (
        <main className="choose-body">
          <div className="choose-left">
            {state.status === 'reopen' ? (
              <Reopen name={state.name} />
            ) : state.canPick ? (
              <First />
            ) : (
              <OtherBrowser />
            )}
            {state.error && <p className="error-line">{state.error}</p>}
          </div>
          {state.status === 'choose' && state.canPick && <Sample />}
        </main>
      )}
    </div>
  )
}

function First() {
  return (
    <>
      <h1>The 3D canvas you and your AI agents draw in.</h1>
      <p className="choose-lead">
        Draw a home by hand, or ask Claude Code or Cursor to draw it while you watch. Each design is a file in
        a folder on your computer. No sign up is needed.
      </p>
      <div className="choose-actions">
        <button type="button" className="btn primary lg" onClick={() => void chooseFolder()}>
          <FolderOpen size={16} aria-hidden="true" />
          Choose a folder to start
        </button>
      </div>
      <p className="choose-note">Chrome will ask you to let Make Room edit files in that folder.</p>
    </>
  )
}

/** The sample home, live. It shows what Make Room makes before the person sets anything up. */
function Sample() {
  return (
    <div className="choose-right">
      <SamplePreview />
      <span className="choose-hint">
        <Rotate3d size={14} aria-hidden="true" />
        Drag to look around
      </span>
    </div>
  )
}

function Reopen({ name }: { name: string }) {
  return (
    <>
      <p className="choose-eyebrow">Welcome back</p>
      <h1 className="sm">Open “{name}” again?</h1>
      <p className="choose-lead">
        Chrome needs your OK each time before Make Room can read this folder. Choose “Allow on every visit” to
        skip this step.
      </p>
      <div className="choose-actions">
        <button type="button" className="btn primary lg" onClick={() => void reopenFolder()}>
          Open {name}
        </button>
        <button type="button" className="link" onClick={() => void chooseFolder()}>
          Choose another folder
        </button>
      </div>
    </>
  )
}

function OtherBrowser() {
  return (
    <>
      <p className="choose-eyebrow warn">This browser can’t save to a folder</p>
      <h1 className="sm">Use Chrome or Edge for the full Make Room.</h1>
      <p className="choose-lead">
        You can still try Make Room here. Designs stay inside this browser, agents can’t reach them, and
        clearing site data removes them. Export anything you want to keep.
      </p>
      <div className="choose-actions">
        <button type="button" className="btn lg" onClick={() => void keepInBrowser()}>
          Try it in this browser
        </button>
      </div>
    </>
  )
}
