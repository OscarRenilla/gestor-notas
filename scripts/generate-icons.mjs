import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(__dirname, '..', 'extension', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function sdRoundedRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  const inv = 1 - a;
  buf[idx] = Math.round(r * a + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * a + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * a + buf[idx + 2] * inv);
  buf[idx + 3] = Math.round(Math.min(255, buf[idx + 3] + a * 255 * (1 - buf[idx + 3] / 255)));
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = size / 2;
  const pad = size * 0.06;
  const radius = size * 0.22;
  const aa = 1.0 / size;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / size;
      const y = (py + 0.5) / size;
      const idx = (py * size + px) * 4;

      // Fondo redondeado #0f172a -> #1e293b gradiente sutil
      const dBg = sdRoundedRect(px + 0.5, py + 0.5, half, half, half - pad, half - pad, radius);
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg));
      if (bgAlpha > 0) {
        const t = y;
        const r = Math.round(15 + t * 15);
        const g = Math.round(23 + t * 18);
        const b = Math.round(42 + t * 20);
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = Math.round(bgAlpha * 255);
      }

      // Borde sutil azul #38bdf8
      const dBorder = Math.abs(dBg + 0.5) - Math.max(0.8, size * 0.03);
      if (dBorder < 1) {
        const borderAlpha = Math.max(0, Math.min(1, 0.5 - dBorder)) * 0.45 * bgAlpha;
        blendPixel(buf, idx, 56, 189, 248, borderAlpha);
      }

      // Tres barras ascendentes de progreso (#38bdf8)
      const bars = [
        { cx: 0.29, bottom: 0.72, top: 0.52 },
        { cx: 0.48, bottom: 0.72, top: 0.39 },
        { cx: 0.67, bottom: 0.72, top: 0.26 }
      ];
      for (const bar of bars) {
        const barW = 0.062;
        const barH = (bar.bottom - bar.top) / 2;
        const barCy = (bar.bottom + bar.top) / 2;
        const dBar = sdRoundedRect(x, y, bar.cx, barCy, barW, barH, 0.03) / aa;
        if (dBar < 1) {
          const a = Math.max(0, Math.min(1, 0.5 - dBar));
          blendPixel(buf, idx, 56, 189, 248, a);
        }
      }

      // Checkmark verde (#34d399) superpuesto en la esquina inferior derecha
      const dCheck1 = (sdSegment(x, y, 0.45, 0.64, 0.57, 0.75) - 0.042) / aa;
      const dCheck2 = (sdSegment(x, y, 0.57, 0.75, 0.79, 0.49) - 0.042) / aa;
      const dCheck = Math.min(dCheck1, dCheck2);
      if (dCheck < 1) {
        const a = Math.max(0, Math.min(1, 0.5 - dCheck));
        blendPixel(buf, idx, 52, 211, 153, a);
      }
    }
  }

  return encodePNG(size, size, buf);
}

for (const size of [16, 48, 128]) {
  const png = renderIcon(size);
  const outPath = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${png.length} bytes)`);
}
