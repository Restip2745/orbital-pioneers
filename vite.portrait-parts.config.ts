import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Part-layer random character page: `npm run build:portrait-parts`.
// One self-contained file. Not part of the game build.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: 'dist-portrait-parts', rollupOptions: { input: 'portrait-parts.html' } },
})
