import { defineConfig } from 'vite'

// The viewer that goes inside exported designs: one self-contained script, no network needed.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'public',
    emptyOutDir: false,
    minify: true,
    lib: { entry: 'viewer/main.ts', formats: ['iife'], name: 'MakeRoomViewer', fileName: () => 'viewer.js' },
  },
})
