// The Node side of the hub: the shared hub from the engine, plus watching the folder for outside edits.

import { type FSWatcher, watch } from 'node:fs'
import { Hub as BaseHub } from '@makeroom/engine'
import type { FileStore } from './store.ts'

export { type ActivityEntry, HubError, type Op, type OpenFile, type Origin } from '@makeroom/engine'

export class Hub extends BaseHub {
  declare store: FileStore
  private watcher?: FSWatcher
  private settling = new Map<string, ReturnType<typeof setTimeout>>()

  watch(): void {
    this.watcher = watch(this.store.dir, (_event, filename) => {
      if (!filename || String(filename).startsWith('.')) return
      // A design saved with the old ending gets the new one; that rename comes back here as a change.
      if (String(filename).endsWith('.shape')) return void this.store.adopt()
      if (!String(filename).endsWith('.makeroom')) return
      const name = String(filename).slice(0, -'.makeroom'.length)
      // A save from outside comes as several events, the first while the file is still half written.
      // Wait for them to stop, then read once.
      clearTimeout(this.settling.get(name))
      this.settling.set(
        name,
        setTimeout(() => void this.take(name, 3), 40),
      )
    })
  }

  /**
   * Read a design that changed on disk, then look twice more over the next half second. The system can
   * report two quick saves as one change, or report it while the file is half written; a later look
   * catches both. A look that finds nothing new costs one read of an open design.
   */
  private async take(name: string, looks: number): Promise<void> {
    this.settling.delete(name)
    await this.reloadFromDisk(name)
    this.onFilesChanged?.()
    if (looks > 1 && !this.settling.has(name))
      this.settling.set(
        name,
        setTimeout(() => void this.take(name, looks - 1), 250),
      )
  }

  override close(): void {
    for (const t of this.settling.values()) clearTimeout(t)
    this.watcher?.close()
    super.close()
  }
}
