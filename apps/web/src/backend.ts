// The one thing the editor and Home know about where designs live. Two backends implement it:
// the local core (the desktop app: a process on this computer that also serves agents over MCP), and
// the in-browser one (a folder the person picked, or the browser's own storage).

export interface FileInfo {
  name: string
  updatedAt: number
  size: number
  hasThumb: boolean
  /** When the thumbnail was last written, so the page knows to show the new one. */
  thumbAt: number
}

/** A starting point on Home. thumb is a picture URL, when there is one. */
export interface TemplateInfo {
  id: string
  label: string
  note: string
  /** start, homes, rooms, work, things, or mine for a template the person saved. */
  group?: string
  thumb?: string | null
}

export interface Info {
  version: string
  /** Where designs are saved, as shown to the person. */
  dir: string
  displayDir: string
  kind: Backend['kind']
  agents?: { name: string; last: number; file?: string }[]
  /** How agents connect, when the backend serves MCP. */
  mcp?: { command: string[]; http: string }
}

export interface Backend {
  /** app: the local core. folder: a folder picked in the browser. browser: the browser's own storage. */
  kind: 'app' | 'folder' | 'browser'
  folderName: string

  // The open design, live.
  on(handler: (msg: any) => void): () => void
  /** Show a design (or Home, with null) and start getting its updates. */
  open(file: string | null): void
  /** Apply a batch of changes. Resolves with the ids of created parts. */
  ops(ops: unknown[]): Promise<string[][]>
  send(msg: { t: string; paused?: boolean; agent?: string }): void
  /** Answers what the core asks of the open window for agents: screenshots, exports, selecting a part. */
  responder?: (msg: any) => Promise<unknown>

  // Files.
  info(): Promise<Info>
  files(): Promise<FileInfo[]>
  templates(): Promise<TemplateInfo[]>
  create(name: string, template?: string, markup?: string): Promise<{ name: string }>
  rename(name: string, to: string): Promise<{ name: string }>
  duplicate(name: string): Promise<{ name: string }>
  trash(name: string): Promise<unknown>

  // Pictures and exports.
  thumbUrl(file: FileInfo): Promise<string | null>
  saveThumb(name: string, png: Blob): Promise<unknown>
  assetUrl(src: string): Promise<string | null>
  /** Store a picture and return the path designs use for it. */
  saveAsset(file: Blob, ext: string): Promise<string>
  /** Save an export and return the file name it got. */
  saveExport(fileName: string, data: Blob): Promise<string>
  exportUrl(fileName: string): Promise<string | null>
  /** Save a design as a starting point. picture is a PNG of it for Home. */
  saveTemplate(name: string, markup: string, picture?: Blob): Promise<string>
  /** Bring back the design last moved to the trash under this name. Only where the backend can. */
  restore?(name: string): Promise<{ name: string }>
  /** Show a design or an export in the file manager. Only where the backend can. */
  reveal?(what: { design: string } | { export: string }): Promise<unknown>
}

let active: Backend | null = null

export function backend(): Backend {
  if (!active) throw new Error('Make Room has not started yet')
  return active
}

export function setBackend(b: Backend): void {
  active = b
  if (typeof window !== 'undefined') (window as any).__makeroomBackend = b
}
