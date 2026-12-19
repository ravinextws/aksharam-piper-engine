// aksharam-piper-engine — Piper text-to-speech in a Web Worker.
// Copyright (C) 2026 the aksharam-piper-engine authors. Licensed under GPL-3.0-or-later; see LICENSE.
//
// Runs Piper off the main thread: espeak-ng (WASM) turns text into phonemes, then the
// voice model (ONNX, via onnxruntime-web) turns phonemes into audio samples.
// Start it with  new Worker('<dist folder>/piper-worker.js', { type: 'module' }); it loads
// its other files from the same folder. Voices are read from the page's origin-private
// file system (OPFS), folder 'piper-voices': <key>.onnx and <key>.onnx.json.
//
// Messages in:  { id, type: 'synth', voice, speaker, texts: [string] }
//               { type: 'cancel', id }   — drop a queued job, or stop it between lines
// Messages out: { id, ok: true, sampleRate, pcms: [Float32Array] } | { id, ok: false, error }
import * as ort from 'onnxruntime-web/wasm'

// The engine's own files sit next to this script
const here = name => new URL(`./${name}`, self.location.href).href
const assets = {
  ortMjs: here('ort-wasm-simd-threaded.mjs'),
  ortWasm: here('ort-wasm-simd-threaded.wasm'),
  phJs: here('piper_phonemize.js'),
  phWasm: here('piper_phonemize.wasm'),
  phData: here('piper_phonemize.data'),
}
let createPhonemizer = null
let phonemizer = null
let phonemizerOut = null
const voices = new Map()   // voice key → { session, config }

// The phonemizer is a classic script, and dev servers (e.g. Vite) may refuse to serve
// modules from their static folder; loading both as blob modules works everywhere.
async function blobModule(url, suffix = '') {
  const code = await (await fetch(url)).text()
  return URL.createObjectURL(new Blob([code + suffix], { type: 'text/javascript' }))
}

let ready = null
function init() {
  ready ??= (async () => {
    ort.env.wasm.wasmPaths = { mjs: await blobModule(assets.ortMjs), wasm: assets.ortWasm }
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
    const mod = await import(/* @vite-ignore */ await blobModule(assets.phJs, '\nexport default createPiperPhonemize;'))
    createPhonemizer = mod.default
  })()
  return ready
}

async function getPhonemizer() {
  phonemizer ??= await createPhonemizer({
    print: line => { phonemizerOut = line },
    printErr: () => {},
    locateFile: url => url.endsWith('.wasm') ? assets.phWasm : url.endsWith('.data') ? assets.phData : url,
  })
  return phonemizer
}

// One instance is reused across lines; if it has exited after a run, make a fresh one.
async function phonemize(text, espeakVoice) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const mod = await getPhonemizer()
    phonemizerOut = null
    try {
      mod.callMain(['-l', espeakVoice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data'])
    } catch {
      phonemizer = null
      continue
    }
    if (phonemizerOut) return JSON.parse(phonemizerOut).phonemes.flat()
    phonemizer = null
  }
  throw new Error('Phonemizer failed')
}

async function loadVoice(key) {
  if (voices.has(key)) return voices.get(key)
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('piper-voices')
  const read = async name => (await dir.getFileHandle(name)).getFile()
  const config = JSON.parse(await (await read(key + '.onnx.json')).text())
  const session = await ort.InferenceSession.create(await (await read(key + '.onnx')).arrayBuffer(), { executionProviders: ['wasm'] })
  // Keep only the most recent voice in memory (each is ~60–80 MB)
  voices.clear()
  voices.set(key, { session, config })
  return voices.get(key)
}

// Piper's input layout: ^ _ (phoneme _)* $  — using the voice's own phoneme→id table
function phonemeIds(phonemes, map) {
  const id = p => map[p][0]
  const ids = [id('^'), id('_')]
  for (const p of phonemes) if (map[p]) ids.push(id(p), id('_'))
  ids.push(id('$'))
  return ids
}

const cancelled = new Set()   // ids of jobs the page no longer wants

async function synth({ id, voice, speaker, texts }) {
  await init()
  const { session, config } = await loadVoice(voice)
  const inf = config.inference ?? {}
  const pcms = []
  for (const text of texts) {
    if (cancelled.has(id)) throw new Error('cancelled')
    // Nothing pronounceable (punctuation or symbols only): an empty, zero-length clip
    if (!/[\p{L}\p{N}]/u.test(text)) { pcms.push(new Float32Array(0)); continue }
    const ids = phonemeIds(await phonemize(text, config.espeak.voice), config.phoneme_id_map)
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
      scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8])),
    }
    if (config.num_speakers > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(speaker ?? 0)]))
    const { output } = await session.run(feeds)
    pcms.push(new Float32Array(output.data))
  }
  return { sampleRate: config.audio.sample_rate, pcms }
}

// One job at a time: the model session can't run two inferences at once
let queue = Promise.resolve()
self.onmessage = ({ data }) => {
  if (data.type === 'cancel') { cancelled.add(data.id); return }
  if (data.type !== 'synth') return
  queue = queue.then(async () => {
    try {
      if (cancelled.has(data.id)) throw new Error('cancelled')
      const result = await synth(data)
      self.postMessage({ id: data.id, ok: true, ...result }, result.pcms.map(p => p.buffer))
    } catch (err) {
      self.postMessage({ id: data.id, ok: false, error: String(err?.message ?? err) })
    } finally {
      cancelled.delete(data.id)
    }
  })
}
