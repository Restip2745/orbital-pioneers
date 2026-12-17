import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Pre-drawn portrait test page: `npm run build:portrait-bitmap`.
// One self-contained file. Not part of the game build.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: 'dist-portrait-bitmap', rollupOptions: { input: 'portrait-bitmap.html' } },
})
