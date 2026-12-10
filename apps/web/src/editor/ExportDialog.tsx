import { useEffect, useState } from 'react'
import { backend } from '../backend'
import { withoutFurniture } from './bare'
import { type ExportFormat, type ExportResult, runExport } from './exports'
import { type EditorStore, useEditor } from './store'
import { walker } from './walk'

const FORMATS: { id: ExportFormat; title: string; note: string; ext: string }[] = [
  {
    id: 'viewer',
    title: 'Web viewer',
    note: 'One HTML file. Opens in any browser, phones too.',
    ext: '.html',
  },
  { id: 'png', title: 'Image', note: 'A PNG of the design in 3D.', ext: '.png' },
  { id: 'pdf', title: 'Plan', note: 'The floor plan with room sizes, on one page.', ext: '.pdf' },
  {
    id: 'csv',
    title: 'Parts list',
    note: 'Every room and part with its size, as a spreadsheet.',
    ext: '.csv',
  },
  { id: 'glb', title: '3D model', note: 'For other 3D apps.', ext: '.glb' },
  { id: 'template', title: 'Template', note: 'Start new designs from this one.', ext: 'Home' },
]

function size(n?: number) {
  if (!n) return ''
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`
}

export function ExportDialog({ store }: { store: EditorStore }) {
  const open = useEditor(store, (s) => s.exportOpen)
  const name = useEditor(store, (s) => s.name)
  const walking = useEditor(store, (s) => s.view === 'walk')
  const [format, setFormat] = useState<ExportFormat>('viewer')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ExportResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [templateName, setTemplateName] = useState(name)
  /** Names of the templates this person has already saved, to warn before one is replaced. */
  const [mine, setMine] = useState<string[]>([])

  useEffect(() => {
    if (open) {
      setResult(null)
      setError(null)
      setTemplateName(name)
      void backend()
        .templates()
        .then((all) => setMine(all.filter((t) => t.id.startsWith('mine:')).map((t) => t.label.toLowerCase())))
        .catch(() => {})
    }
  }, [open, name])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && store.set({ exportOpen: false })
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, store])

  if (!open) return null
  const go = async () => {
    const { doc, problems, cut } = store.state
    // From Walk, the picture shows what the person sees: their spot, and no furniture if it's switched off.
    const whole = store.state.scene
    const scene = whole && walking && !store.state.furniture ? withoutFurniture(whole) : whole
    if (!scene || !doc) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult(
        await runExport(format, {
          name,
          scene,
          doc,
          problems,
          cut,
          templateName,
          walk: walking ? { ...walker } : undefined,
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const current = FORMATS.find((f) => f.id === format)!
  const replaces = format === 'template' && mine.includes(templateName.trim().toLowerCase())
  return (
    <div className="scrim" onClick={() => store.set({ exportOpen: false })}>
      <div
        className="dialog"
        role="dialog"
        aria-label={`Export ${name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h2>Export {name}</h2>
          <p className="muted lead-sm">Pick how you want to share it.</p>
        </div>
        <div className="formats">
          {FORMATS.map((f) => (
            <button
              type="button"
              key={f.id}
              className={`format${f.id === format ? ' on' : ''}`}
              onClick={() => setFormat(f.id)}
            >
              <span className="radio" />
              <span className="format-text">
                <strong>{f.title}</strong>
                <span>{f.id === 'png' && walking ? 'A PNG from where you stand in Walk.' : f.note}</span>
              </span>
              <span className="format-ext">{f.ext}</span>
            </button>
          ))}
        </div>
        {format === 'template' && (
          <label className="field">
            <span className="muted">Template name</span>
            <input
              type="text"
              className="text-input"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
            />
            {replaces && !result && (
              <span className="field-note warn">
                You already have a template called “{templateName.trim()}”. Saving replaces it.
              </span>
            )}
          </label>
        )}
        {result && (
          <p className="export-done">
            {result.template ? (
              <>Saved as a template. It’s on Home under Start from a template.</>
            ) : (
              <>
                Saved {result.fileName} ({size(result.bytes)}).{' '}
                {['viewer', 'png', 'pdf'].includes(result.format) && (
                  <>
                    <button
                      type="button"
                      className="link"
                      onClick={async () => {
                        const url = await backend().exportUrl(result.fileName!)
                        if (url) window.open(url, '_blank', 'noreferrer')
                      }}
                    >
                      Open
                    </button>{' '}
                    ·{' '}
                  </>
                )}
                {backend().reveal ? (
                  <button
                    type="button"
                    className="link"
                    onClick={() => void backend().reveal?.({ export: result.fileName! })}
                  >
                    Show in folder
                  </button>
                ) : (
                  <>
                    It’s in the exports folder inside{' '}
                    {backend().kind === 'browser' ? 'this browser' : backend().folderName}.
                  </>
                )}
              </>
            )}
          </p>
        )}
        {error && <p className="error-line">{error}</p>}
        <div className="dialog-foot">
          <span className="muted small">
            {format === 'template'
              ? 'Saves to your templates'
              : 'Saves to the exports folder in your Make Room folder'}
          </span>
          <div className="dialog-btns">
            <button type="button" className="btn" onClick={() => store.set({ exportOpen: false })}>
              {result ? 'Done' : 'Cancel'}
            </button>
            <button type="button" className="btn primary" disabled={busy} onClick={go}>
              {busy ? 'Exporting…' : `Export ${current.title.toLowerCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
