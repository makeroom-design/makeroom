// Which folder Make Room works in. The person picks it once; the browser remembers the pick but may ask for
// permission again on a later visit. Browsers that can't open folders keep designs in their own storage.

import { useSyncExternalStore } from 'react'
import { setBackend } from '../backend'
import { CoreBackend, findCore } from '../core/backend'
import { startBackend } from './backend'

export type FolderState =
  | { status: 'loading' }
  /** Nothing picked yet. */
  | { status: 'choose'; canPick: boolean; error?: string }
  /** A folder was picked before; the browser wants the person's OK again. */
  | { status: 'reopen'; name: string; error?: string }
  | { status: 'ready'; name: string; kind: 'app' | 'folder' | 'browser' }

type Handle = FileSystemDirectoryHandle & {
  queryPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>
}

const canPick = typeof window !== 'undefined' && 'showDirectoryPicker' in window
const BROWSER_KEY = 'makeroom.storage'

let state: FolderState = { status: 'loading' }
const listeners = new Set<() => void>()
let remembered: Handle | null = null

function set(next: FolderState): void {
  state = next
  for (const l of listeners) l()
}

function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open('makeroom', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('kv')
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
}

async function kv<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db()
  return new Promise<T>((ok, fail) => {
    const req = run(d.transaction('kv', mode).objectStore('kv'))
    req.onsuccess = () => ok(req.result as T)
    req.onerror = () => fail(req.error)
  })
}

async function enter(root: FileSystemDirectoryHandle, kind: 'folder' | 'browser', fresh: boolean) {
  const name = kind === 'browser' ? 'This browser' : root.name
  await startBackend(root, name, kind, fresh)
  set({ status: 'ready', name, kind })
}

let started: Promise<void> | null = null

/** Work out where things stand when the page loads. Safe to call more than once. */
export function initFolder(): Promise<void> {
  started ??= init()
  return started
}

async function init(): Promise<void> {
  try {
    // Inside the desktop app the local core answers at this address, and it owns the designs.
    const core = new URLSearchParams(location.search).get('backend') === 'folder' ? null : await findCore()
    if (core) {
      setBackend(new CoreBackend(core))
      return set({ status: 'ready', name: core.displayDir, kind: 'app' })
    }
    if (localStorage.getItem(BROWSER_KEY) === 'browser') return await keepInBrowser(false)
    if (!canPick) return set({ status: 'choose', canPick })
    remembered = (await kv<Handle | undefined>('readonly', (s) => s.get('folder'))) ?? null
    if (!remembered) return set({ status: 'choose', canPick })
    if ((await remembered.queryPermission({ mode: 'readwrite' })) === 'granted')
      return await enter(remembered, 'folder', false)
    set({ status: 'reopen', name: remembered.name })
  } catch (e) {
    set({ status: 'choose', canPick, error: (e as Error).message })
  }
}

/** Open the browser's folder picker. Must run from a click. */
export async function chooseFolder(): Promise<void> {
  let handle: Handle
  try {
    handle = await (window as any).showDirectoryPicker({ id: 'makeroom', mode: 'readwrite' })
  } catch (e) {
    // Closing the picker isn't an error.
    if ((e as DOMException).name === 'AbortError') return
    return set({ status: 'choose', canPick, error: (e as Error).message })
  }
  try {
    await kv('readwrite', (s) => s.put(handle, 'folder'))
    localStorage.removeItem(BROWSER_KEY)
    // A design may be open from the last folder; start clean in the new one.
    if (state.status === 'ready') {
      location.href = '/'
      return
    }
    await enter(handle, 'folder', true)
  } catch (e) {
    set({ status: 'choose', canPick, error: (e as Error).message })
  }
}

/** Ask the browser to let Make Room back into the remembered folder. Must run from a click. */
export async function reopenFolder(): Promise<void> {
  if (!remembered) return set({ status: 'choose', canPick })
  try {
    if ((await remembered.requestPermission({ mode: 'readwrite' })) !== 'granted')
      return set({
        status: 'reopen',
        name: remembered.name,
        error: 'Make Room needs permission to edit files in this folder.',
      })
    await enter(remembered, 'folder', false)
  } catch (e) {
    set({ status: 'reopen', name: remembered.name, error: (e as Error).message })
  }
}

/** Keep designs inside the browser, for browsers that can't open folders. */
export async function keepInBrowser(fresh = true): Promise<void> {
  try {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('designs', {
      create: true,
    })
    localStorage.setItem(BROWSER_KEY, 'browser')
    void navigator.storage.persist?.()
    await enter(root, 'browser', fresh)
  } catch (e) {
    set({ status: 'choose', canPick, error: `This browser can't store designs: ${(e as Error).message}` })
  }
}

export function useFolder(): FolderState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => state,
  )
}
