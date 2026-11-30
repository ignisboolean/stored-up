// Generates the app icons (an open book on a warm gradient) as PNGs with no
// dependencies. Run once and commit the output:
//   node scripts/make-icons.js
// The artwork stays inside the central 80% so the icons also work as "maskable".

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
const SIZES = [
  ['icon-180.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
];

// ---------- geometry (unit square, y down) ----------

function quad(p0, c, p1, n = 32) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const d = t * t;
    pts.push([a * p0[0] + b * c[0] + d * p1[0], a * p0[1] + b * c[1] + d * p1[1]]);
  }
  return pts;
}

function page(side) {
  // side = -1 (left) or +1 (right); spine at x = 0.5
  const sx = (x) => 0.5 + side * x;
  const top = quad([sx(0.012), 0.37], [sx(0.15), 0.29], [sx(0.31), 0.32]);
  const bottom = quad([sx(0.31), 0.7], [sx(0.15), 0.67], [sx(0.012), 0.74]);
  return [...top, ...bottom];
}

function cover(side) {
  // a slightly larger, darker shape behind each page (the book cover)
  const sx = (x) => 0.5 + side * x;
  const top = quad([sx(0), 0.4], [sx(0.16), 0.32], [sx(0.335), 0.345]);
  const bottom = quad([sx(0.335), 0.735], [sx(0.16), 0.705], [sx(0), 0.78]);
  return [...top, ...bottom];
}

const RIBBON = [
  [0.535, 0.7],
  [0.575, 0.7],
  [0.575, 0.86],
  [0.555, 0.835],
  [0.535, 0.86],
];

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const SHAPES = {
  coverL: cover(-1),
  coverR: cover(1),
  pageL: page(-1),
  pageR: page(1),
  ribbon: RIBBON,
};

// text lines on the pages
function onLine(x, y) {
  for (const side of [-1, 1]) {
    const dx = side * (x - 0.5);
    if (dx < 0.06 || dx > 0.27) continue;
    for (let k = 0; k < 5; k++) {
      // follow the page curve roughly
      const base = 0.42 + k * 0.055 - 0.03 * Math.sin((dx / 0.31) * Math.PI) + 0.012 * (dx / 0.31);
      if (Math.abs(y - base) < 0.0075) return true;
    }
  }
  return false;
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const BG_TOP = hex('#e9a066');
const BG_BOTTOM = hex('#b8552c');
const COVER = hex('#7a3320');
const PAGE = hex('#fff8ee');
const LINE = hex('#ead6c2');
const RIBBON_C = hex('#9f2f2a');

function colorAt(x, y) {
  if (inPoly(x, y, SHAPES.ribbon) && y > 0.72) return RIBBON_C;
  const onPage = inPoly(x, y, SHAPES.pageL) || inPoly(x, y, SHAPES.pageR);
  if (onPage) return onLine(x, y) ? LINE : PAGE;
  if (inPoly(x, y, SHAPES.coverL) || inPoly(x, y, SHAPES.coverR)) return COVER;
  if (inPoly(x, y, SHAPES.ribbon)) return RIBBON_C;
  const t = Math.min(1, Math.max(0, (x + y) / 2));
  return BG_TOP.map((c, i) => c + (BG_BOTTOM[i] - c) * t);
}

function render(size, ss = 4) {
  const px = Buffer.alloc(size * size * 3);
  for (let py = 0; py < size; py++) {
    for (let pxi = 0; pxi < size; pxi++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = colorAt((pxi + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = ss * ss;
      const o = (py * size + pxi) * 3;
      px[o] = Math.round(r / n);
      px[o + 1] = Math.round(g / n);
      px[o + 2] = Math.round(b / n);
    }
  }
  return px;
}

// ---------- PNG encoding ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePNG(size, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
for (const [name, size] of SIZES) {
  writeFileSync(join(OUT, name), encodePNG(size, render(size)));
  console.log(`wrote icons/${name} (${size}×${size})`);
}
