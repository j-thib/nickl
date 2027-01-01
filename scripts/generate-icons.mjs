// Generates the raster app icons from the Nickl mark.
//
//   node scripts/generate-icons.mjs
//
// Home screens don't take SVG: iOS reads a PNG `apple-touch-icon` and Android
// needs PNG entries in the web manifest. Without them an installed app gets a
// generated letter tile instead of the logo. The mark is simple geometry — a
// disc split on one diagonal with a hairline on the other, as drawn in
// public/favicon.svg — so it's rasterised here directly, which keeps the
// project free of an image-processing dependency. Re-run after changing the
// brand colours or the mark, and commit the output.

import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const FOREST = [0x2f, 0x5d, 0x50]
const CLAY = [0xc9, 0x7b, 0x5b]
const CREAM = [0xfa, 0xfa, 0xf8]
const SAND = [0xf5, 0xf2, 0xec]

const SAMPLES = 4 // 4×4 supersampling per pixel for smooth edges

/**
 * Colour of the mark at a point, in the favicon's own 64-unit space, or null
 * outside the disc.
 */
function markAt(x, y) {
  if (Math.hypot(x - 32, y - 32) > 30) return null
  if (Math.abs(x - y) / Math.SQRT2 <= 0.5) return CREAM // the hairline
  return x + y > 64 ? CLAY : FOREST
}

/**
 * @param size        output width and height in pixels
 * @param markScale   disc diameter as a fraction of the canvas
 * @param background  RGB fill behind the disc, or null for transparent
 */
function render(size, markScale, background) {
  const pixels = Buffer.alloc(size * size * 4)
  // The disc is 60 units across in favicon space.
  const unitsPerPixel = 60 / (size * markScale)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = (px + (sx + 0.5) / SAMPLES - size / 2) * unitsPerPixel + 32
          const y = (py + (sy + 0.5) / SAMPLES - size / 2) * unitsPerPixel + 32
          const colour = markAt(x, y) ?? background
          if (colour) {
            r += colour[0]
            g += colour[1]
            b += colour[2]
            a += 1
          }
        }
      }
      const i = (py * size + px) * 4
      if (a > 0) {
        pixels[i] = Math.round(r / a)
        pixels[i + 1] = Math.round(g / a)
        pixels[i + 2] = Math.round(b / a)
        pixels[i + 3] = Math.round((a / (SAMPLES * SAMPLES)) * 255)
      }
    }
  }
  return encodePng(size, pixels)
}

// --- Minimal PNG encoder (8-bit RGBA) ----------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // colour type: RGBA
  // Each scanline is prefixed with filter type 0 (none).
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// --- Outputs -----------------------------------------------------------------

const OUTPUTS = [
  // Standard manifest icons: the disc on a transparent canvas, like the favicon.
  { file: 'pwa-192.png', size: 192, markScale: 0.94, background: null },
  { file: 'pwa-512.png', size: 512, markScale: 0.94, background: null },
  // Maskable: full-bleed sand with the disc inside the central 80% "safe
  // zone", so Android can crop it to a circle, squircle or teardrop.
  { file: 'pwa-maskable-512.png', size: 512, markScale: 0.6, background: SAND },
  // iOS: must be opaque (transparency turns black) and is rounded by the OS.
  { file: 'apple-touch-icon.png', size: 180, markScale: 0.68, background: SAND },
]

for (const { file, size, markScale, background } of OUTPUTS) {
  const png = render(size, markScale, background)
  writeFileSync(new URL(`../public/${file}`, import.meta.url), png)
  console.log(`public/${file}  ${size}×${size}  ${png.length} bytes`)
}
