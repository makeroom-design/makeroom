// The live link between the screens and the open design. It passes straight through to the backend.

import type { MakeRoomDoc } from '@makeroom/engine'
import { backend } from './backend'

export interface Activity {
  entries: { who: string; text: string; time: number }[]
  agents: { name: string; last: number; paused?: boolean; canUndo?: boolean; undoAlso?: number }[]
  paused: boolean
  canUndoRun: boolean
}

export interface DocState {
  file: string
  version: number
  doc: MakeRoomDoc
  error?: string
  canUndo: boolean
  canRedo: boolean
  saveFailed?: string
}

export const sync = {
  on: (h: (msg: any) => void) => backend().on(h),
  /** Show a design (or Home, with null) and start getting its updates. */
  open: (file: string | null) => backend().open(file),
  /** Apply a batch of changes. Resolves with the ids of created parts. */
  ops: (ops: unknown[]) => backend().ops(ops),
  send: (msg: { t: string; paused?: boolean; agent?: string }) => backend().send(msg),
}
