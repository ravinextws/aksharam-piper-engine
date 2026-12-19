# Third-party components

The files in `dist/` contain or are built from these components.

| Component | Files in `dist/` | Licence | Source |
| --- | --- | --- | --- |
| espeak-ng (speech data and phonemizer) | `piper_phonemize.wasm`, `piper_phonemize.data`, `piper_phonemize.js` | GPL-3.0-or-later | https://github.com/espeak-ng/espeak-ng |
| piper-phonemize | same files as above | MIT | https://github.com/rhasspy/piper-phonemize |
| piper-wasm (WebAssembly build of the two above) | same files as above | MIT (package) | https://github.com/diffusion-studio/piper-wasm |
| ONNX Runtime Web | `piper-worker.js` (bundled), `ort-wasm-simd-threaded.mjs`, `ort-wasm-simd-threaded.wasm` | MIT | https://github.com/microsoft/onnxruntime |

Because espeak-ng is GPL-3.0-or-later, this engine as a whole is distributed under
GPL-3.0-or-later (see `LICENSE`).

Voice models are not part of this engine. Each Piper voice has its own licence, listed in its
model card at https://huggingface.co/rhasspy/piper-voices.
