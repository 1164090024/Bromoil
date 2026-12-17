// audit.mjs — the small static gate for rules a compiler cannot see.
//
// 1. GPU vendor names may appear only in the compat policy layer (and tests),
//    never as ad-hoc branches in business code.
// 2. The shipped compat.json stays schema v1, small, and empty by default.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const desktop = resolve(here, '..');
const src = join(desktop, 'src');
const VENDOR = /\b(nvidia|adreno|mali|radeon|geforce|tesla|rtx)\b/gi;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const problems = [];
for (const file of walk(src)) {
  const rel = relative(desktop, file).replace(/\\/g, '/');
  if (rel.includes('/compat.')) continue;
  if (rel.endsWith('.test.ts') || rel.endsWith('.test.tsx') || rel.includes('/__tests__/')) continue;
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    VENDOR.lastIndex = 0;
    const m = VENDOR.exec(line);
    if (m) problems.push(`${rel}:${i + 1}: vendor name "${m[0]}" outside compat: ${line.trim().slice(0, 100)}`);
  }
}

const compatPath = join(src, 'shared', 'compat.json');
const compatText = readFileSync(compatPath, 'utf8');
if (Buffer.byteLength(compatText) > 64 * 1024) problems.push('src/shared/compat.json is larger than 64 KB');
try {
  const cfg = JSON.parse(compatText);
  if (cfg.schema !== 1 || !Array.isArray(cfg.rules) || typeof cfg.kill !== 'object' || cfg.kill === null) {
    problems.push('src/shared/compat.json: expected schema 1 with rules[] and kill{}');
  }
  if (cfg.rules.length > 128) problems.push('src/shared/compat.json: more than 128 rules');
} catch (e) {
  problems.push(`src/shared/compat.json: invalid JSON (${e.message})`);
}

if (problems.length) {
  console.error('audit failed:');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('audit ok');
