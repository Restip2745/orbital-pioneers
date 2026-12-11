import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Stand-alone portrait generator test page: `npm run build:portrait` writes one
// self-contained dist-portrait/portrait.html. Not part of the game build.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: 'dist-portrait', rollupOptions: { input: 'portrait.html' } },
})
