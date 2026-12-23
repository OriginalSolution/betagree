import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const CRIMSON = [0x8e, 0x0a, 0x1e, 255];
const YELLOW = [0xff, 0xd6, 0x0a, 255];

mkdirSync(ROOT, { recursive: true });
writePng(join(ROOT, 'icon-192.png'), 192);
writePng(join(ROOT, 'icon-512.png'), 512);
writePng(join(ROOT, 'apple-touch-icon.png'), 180);
console.log('Wrote BetAgree Shootout PWA icons');

function writePng(path, size) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const color = inLetterB(x, y, size) ? YELLOW : CRIMSON;
      pixels[i] = color[0];
      pixels[i + 1] = color[1];
      pixels[i + 2] = color[2];
      pixels[i + 3] = color[3];
    }
  }
  writeFileSync(path, encodePng(size, size, pixels));
}

function inLetterB(x, y, size) {
  const nx = x / size;
  const ny = y / size;
  const stem = nx >= 0.28 && nx <= 0.42 && ny >= 0.2 && ny <= 0.8;
  const top = inBowl(nx, ny, 0.42, 0.36, 0.24, 0.16);
  const bot = inBowl(nx, ny, 0.42, 0.64, 0.26, 0.18);
  return stem || top || bot;
}

function inBowl(nx, ny, cx, cy, rx, ry) {
  const dx = (nx - cx) / rx;
  const dy = (ny - cy) / ry;
  const outer = dx * dx + dy * dy <= 1;
  const inner = ((nx - cx) / (rx * 0.48)) ** 2 + ((ny - cy) / (ry * 0.48)) ** 2 <= 1;
  return outer && !inner && nx >= cx - 0.02;
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function crc32(buf) {
  let crc = ~0;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
