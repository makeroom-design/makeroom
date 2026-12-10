// Runs in the window before the editor loads. It tells the page it's inside the desktop app, so the
// top bar can leave room for the window buttons, and passes news about updates back and forth.

import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('makeroomDesktop', {
  platform: process.platform,
  updates: {
    get: () => ipcRenderer.invoke('update:get'),
    /** download, cancel, restart, skip, done or check. */
    act: (name: string) => ipcRenderer.send('update:act', name),
    onState: (fn: (state: unknown) => void) => {
      const heard = (_e: unknown, state: unknown) => fn(state)
      ipcRenderer.on('update:state', heard)
      return () => ipcRenderer.removeListener('update:state', heard)
    },
    onOpen: (fn: () => void) => {
      const heard = () => fn()
      ipcRenderer.on('update:open', heard)
      return () => ipcRenderer.removeListener('update:open', heard)
    },
  },
})

window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.classList.add('desktop', `os-${process.platform}`)
})
