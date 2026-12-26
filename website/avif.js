// A picture as AVIF: a third of a PNG, and with sharp letters. Only for new pictures: tests/website-pictures/website.spec.js.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import encode, { init } from '@jsquash/avif/encode.js'

const ENCODER = path.join(import.meta.dirname, 'node_modules/@jsquash/avif/codec/enc/avif_enc.wasm')

let encoder = null // One for all pictures: each new one keeps some hundred MB.

/** `pixels`: four bytes for each one. */
export const asAvif = async ({ pixels, width, height }, options) => {
  encoder ??= init(await WebAssembly.compile(readFileSync(ENCODER)))
  await encoder
  return Buffer.from(await encode({ data: new Uint8Array(pixels), width, height }, options))
}
