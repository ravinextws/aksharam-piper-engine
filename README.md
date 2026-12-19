# aksharam-piper-engine

Offline text-to-speech for the browser: [Piper](https://github.com/rhasspy/piper) voices run in a
Web Worker, with espeak-ng (WebAssembly) for phonemes and ONNX Runtime Web for the voice model.
The [Aksharam](https://toogle.cloud) Telugu reader uses it to read pages aloud with no server.

The engine is a folder of plain files. An app serves `dist/` and talks to the worker only through
messages.

## Build

```sh
npm install      # also runs the build (prepare)
npm run build    # writes dist/
```

`dist/` holds `piper-worker.js` plus the WASM and data files it loads from its own folder.

## Release

Bump `version` in `package.json` and push to `main`. The [Release workflow](.github/workflows/release.yml)
builds the engine, packs it, and publishes a GitHub release `v<version>` with the package
(`aksharam-piper-engine-<version>.tgz`) attached. Pushes that keep the version only build and check.
Apps install the release package by URL:

```sh
npm install https://github.com/ravinextws/aksharam-piper-engine/releases/download/v<version>/aksharam-piper-engine-<version>.tgz
```

## Use

Install voices into the page's origin-private file system (OPFS), in a folder named
`piper-voices`: `<key>.onnx` and `<key>.onnx.json` from
[rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices). Then:

```js
const worker = new Worker('/piper-engine/piper-worker.js', { type: 'module' })
worker.onmessage = ({ data }) => {
  // { id, ok: true, sampleRate, pcms: [Float32Array] }  one clip per text
  // { id, ok: false, error }
}
worker.postMessage({ id: 1, type: 'synth', voice: 'te_IN-padmavathi-medium', speaker: 0, texts: ['నమస్కారం'] })
worker.postMessage({ type: 'cancel', id: 1 })   // optional: drop the job, or stop it between lines
```

Jobs run one at a time, in order. Text with no letters or digits gives an empty clip.

The worker runs single-threaded unless the page is cross-origin isolated (COOP/COEP headers).

## Licence

GPL-3.0-or-later, because the engine includes espeak-ng. See [LICENSE](LICENSE) and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Voice models are licensed separately by their
authors.
