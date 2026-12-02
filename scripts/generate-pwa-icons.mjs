import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createIconPng(size, maskable = false) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const pad = maskable ? Math.floor(size * 0.16) : Math.floor(size * 0.08);
  const cardMin = pad;
  const cardMax = size - pad;
  const innerSize = cardMax - cardMin;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      // Default cobalt blue background (#1D4ED8)
      let r = 29, g = 78, b = 216, a = 255;

      if (x >= cardMin && x < cardMax && y >= cardMin && y < cardMax) {
        const nx = (x - cardMin) / innerSize;
        const ny = (y - cardMin) / innerSize;
        // White paper card inside
        if (nx >= 0.12 && nx <= 0.88 && ny >= 0.12 && ny <= 0.88) {
          r = 255; g = 255; b = 255;
          // Top-left QR finder
          const inTL = nx >= 0.22 && nx <= 0.44 && ny >= 0.22 && ny <= 0.44;
          const inTLHole = nx >= 0.27 && nx <= 0.39 && ny >= 0.27 && ny <= 0.39;
          const inTLCenter = nx >= 0.305 && nx <= 0.355 && ny >= 0.305 && ny <= 0.355;

          // Top-right QR finder
          const inTR = nx >= 0.56 && nx <= 0.78 && ny >= 0.22 && ny <= 0.44;
          const inTRHole = nx >= 0.61 && nx <= 0.73 && ny >= 0.27 && ny <= 0.39;
          const inTRCenter = nx >= 0.645 && nx <= 0.695 && ny >= 0.305 && ny <= 0.355;

          // Bottom-left QR finder
          const inBL = nx >= 0.22 && nx <= 0.44 && ny >= 0.56 && ny <= 0.78;
          const inBLHole = nx >= 0.27 && nx <= 0.39 && ny >= 0.61 && ny <= 0.73;
          const inBLCenter = nx >= 0.305 && nx <= 0.355 && ny >= 0.645 && ny <= 0.695;

          // Bottom-right print mark
          const inBR1 = nx >= 0.56 && nx <= 0.78 && ny >= 0.56 && ny <= 0.63;
          const inBR2 = nx >= 0.56 && nx <= 0.63 && ny >= 0.56 && ny <= 0.78;
          const inBR3 = nx >= 0.68 && nx <= 0.78 && ny >= 0.70 && ny <= 0.78;

          if ((inTL && !inTLHole) || inTLCenter || (inTR && !inTRHole) || inTRCenter || (inBL && !inBLHole) || inBLCenter) {
            r = 29; g = 78; b = 216;
          } else if (inBR1 || inBR2 || inBR3) {
            r = 15; g = 23; b = 42;
          }
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

const outDir = path.resolve('public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), createIconPng(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), createIconPng(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), createIconPng(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), createIconPng(180, false));
console.log('Generated PWA PNG icons in public/');
