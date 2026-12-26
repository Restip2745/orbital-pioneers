import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { packGlb } from './src/render/packedModel'

/** Squeeze the models harder in a build: it takes about 4 MB off the single file. */
function packModels(single: boolean): Plugin {
  return {
    name: 'pack-models',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const file = id.replace(/\?.*$/, '')
      if (!file.endsWith('.glb.gz')) return null
      const source = gzipSync(packGlb(gunzipSync(readFileSync(file))), { level: 9 })
      if (single) return `export default "data:application/gzip;base64,${source.toString('base64')}"`
      const ref = this.emitFile({ type: 'asset', name: basename(file), source })
      return `export default import.meta.ROLLUP_FILE_URL_${ref}`
    },
  }
}

// `npm run build:single` inlines everything into one index.html so the game
// can be opened from disk or shared as a single file.
export default defineConfig(({ mode }) => ({
  base: './',
  assetsInclude: ['**/*.gz'],
  plugins: [packModels(mode === 'single'), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
  test: { include: ['tests/**/*.test.ts'] },
}))
