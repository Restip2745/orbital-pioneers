import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:single` inlines everything into one index.html so the game
// can be opened from disk or shared as a single file.
export default defineConfig(({ mode }) => ({
  base: './',
  assetsInclude: ['**/*.gz'],
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
  test: { include: ['tests/**/*.test.ts'] },
}))
