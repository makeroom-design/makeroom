// The app's calls for files and where they live. They go to whichever backend is running.

import { backend, type FileInfo, type Info } from './backend'

export type { FileInfo, Info }

export const api = {
  info: () => backend().info(),
  files: () => backend().files(),
  templates: () => backend().templates(),
  create: (name: string, template?: string, markup?: string) => backend().create(name, template, markup),
  rename: (name: string, to: string) => backend().rename(name, to),
  duplicate: (name: string) => backend().duplicate(name),
  trash: (name: string) => backend().trash(name),
  /** A URL for a design's thumbnail, or null when it has none. */
  thumb: (file: FileInfo) => backend().thumbUrl(file),
  saveThumb: (name: string, png: Blob) => backend().saveThumb(name, png),
  /** A URL for a picture stored with the designs. */
  asset: (src: string) => backend().assetUrl(src),
}
