// Builds dist/: the worker bundled with ONNX Runtime, plus the WASM and data files it
// loads at run time. A web app serves the whole folder as static files.
import { build } from 'esbuild'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

// A dependency's folder, found the way Node does: node_modules here or in a parent folder
// (onnxruntime-web doesn't export its package.json, so require.resolve can't be used)
function pkgDir(name) {
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
    if (dirname(dir) === dir) throw new Error(`${name} is not installed`)
  }
}

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')

await build({
  entryPoints: ['src/piper-worker.js'],
  outfile: 'dist/piper-worker.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'inline',
})

const ort = join(pkgDir('onnxruntime-web'), 'dist')
const phonemizer = join(pkgDir('@diffusionstudio/piper-wasm'), 'build')
for (const [dir, file] of [
  [ort, 'ort-wasm-simd-threaded.mjs'],
  [ort, 'ort-wasm-simd-threaded.wasm'],
  [phonemizer, 'piper_phonemize.js'],
  [phonemizer, 'piper_phonemize.wasm'],
  [phonemizer, 'piper_phonemize.data'],
]) cpSync(join(dir, file), join('dist', file))

for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) cpSync(file, join('dist', file))
console.log('built dist/')
