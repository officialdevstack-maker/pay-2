#!/usr/bin/env node
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const TEAL = '#0b6e6e';
const glyph = `<path d="M338 190C338 150 300 128 256 128C208 128 176 152 176 188C176 224 208 236 256 256C304 276 336 288 336 326C336 364 304 384 256 384C212 384 174 362 174 322"
  fill="none" stroke="#fff" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"/>`;

const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="${TEAL}"/>
<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${glyph}</g></svg>`;

await mkdir('public/icons', { recursive: true });
const out = (name, size, scale) =>
  sharp(Buffer.from(svg(scale))).resize(size, size).png().toFile(`public/icons/${name}`);

await Promise.all([
  out('icon-192.png', 192, 1),
  out('icon-512.png', 512, 1),
  out('apple-touch-icon.png', 180, 1),
  out('icon-maskable-512.png', 512, 0.72),
]);
console.log('Icons written to public/icons');
