// gen-icons.mjs — render the Bromoil app icon from its SVG masters into every
// size Tauri bundles, plus the Windows Store tiles, the multi-size .ico and
// the macOS .icns.
//
//   src/assets/brand/bromoil-icon.svg        >= 48 px (ink plate, grain, sheen)
//   src/assets/brand/bromoil-icon-small.svg  <= 32 px (flat plate, no grain)
//
// Chromium does the rasterising (Playwright is already a dev dependency for
// the e2e suite); the container formats are written here so no ImageMagick or
// icon tool is needed. The generated files are committed, so packaging never
// runs this script.
//
//   npm run gen:icons        (writes src-tauri/icons/*)

import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const brandDir = resolve(here, '../src/assets/brand');
const iconsDir = resolve(here, '../src-tauri/icons');
const fullSvg = readFileSync(resolve(brandDir, 'bromoil-icon.svg'), 'utf8');
const smallSvg = readFileSync(resolve(brandDir, 'bromoil-icon-small.svg'), 'utf8');

mkdirSync(iconsDir, { recursive: true });

const browser = await chromium.launch();
const cache = new Map();

async function png(size) {
  if (cache.has(size)) return cache.get(size);
  const svg = size <= 32 ? smallSvg : fullSvg;
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.waitForTimeout(50);
  const bytes = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  const buf = Buffer.from(bytes);
  cache.set(size, buf);
  return buf;
}

function makeIco(entries) {
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ size, data }, i) => {
    const p = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, p);
    header.writeUInt8(size >= 256 ? 0 : size, p + 1);
    header.writeUInt8(0, p + 2);
    header.writeUInt8(0, p + 3);
    header.writeUInt16LE(1, p + 4);
    header.writeUInt16LE(32, p + 6);
    header.writeUInt32LE(data.length, p + 8);
    header.writeUInt32LE(offset, p + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...entries.map((e) => e.data)]);
}

function makeIcns(entries) {
  const chunks = entries.map(({ type, data }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 4, 'ascii');
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 4, 'ascii');
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

const pngFiles = {
  '32x32.png': 32,
  '64x64.png': 64,
  '128x128.png': 128,
  '128x128@2x.png': 256,
  'icon.png': 512,
  'StoreLogo.png': 50,
  'Square30x30Logo.png': 30,
  'Square44x44Logo.png': 44,
  'Square71x71Logo.png': 71,
  'Square89x89Logo.png': 89,
  'Square107x107Logo.png': 107,
  'Square142x142Logo.png': 142,
  'Square150x150Logo.png': 150,
  'Square284x284Logo.png': 284,
  'Square310x310Logo.png': 310,
};

for (const [name, size] of Object.entries(pngFiles)) {
  writeFileSync(resolve(iconsDir, name), await png(size));
  console.log(`${name.padEnd(24)} ${size}px`);
}

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoEntries = [];
for (const size of icoSizes) icoEntries.push({ size, data: await png(size) });
writeFileSync(resolve(iconsDir, 'icon.ico'), makeIco(icoEntries));
console.log(`icon.ico                 ${icoSizes.join(', ')}`);

const icnsTypes = [
  [16, 'icp4'],
  [32, 'icp5'],
  [64, 'icp6'],
  [128, 'ic07'],
  [256, 'ic08'],
  [512, 'ic09'],
  [1024, 'ic10'],
];
const icnsEntries = [];
for (const [size, type] of icnsTypes) icnsEntries.push({ type, data: await png(size) });
writeFileSync(resolve(iconsDir, 'icon.icns'), makeIcns(icnsEntries));
console.log(`icon.icns                ${icnsTypes.map(([s]) => s).join(', ')}`);

await browser.close();
