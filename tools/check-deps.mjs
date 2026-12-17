#!/usr/bin/env node
// check-deps.mjs — verify the staged host only imports the runtime we expect.
//
// Linux: the staged host must need only glibc/libm/dl/ld (the static runtime
// policy); a libstdc++ or libgomp dependency means the staging is wrong.
// Windows: PE import table parsed directly (no dumpbin needed); any non-system
// DLL, e.g. libgomp-1.dll, is a failure. package.mjs calls checkHostDeps()
// before packaging; the CLI is for CI and manual checks.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function rvaToOffset(buf, pe, optionalStart, sections, rva) {
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const va = buf.readUInt32LE(s + 12);
    const vsize = Math.max(buf.readUInt32LE(s + 8), buf.readUInt32LE(s + 16));
    if (rva >= va && rva < va + vsize) {
      return buf.readUInt32LE(s + 20) + (rva - va);
    }
  }
  // Header RVAs are not expected in imports.
  void pe;
  void optionalStart;
  return -1;
}

function cstring(buf, at) {
  if (at < 0 || at >= buf.length) return '';
  let end = at;
  while (end < buf.length && buf[end] !== 0) end++;
  return buf.toString('ascii', at, end);
}

/** Return the imported DLL names of a PE32/PE32+ image. */
export function peImports(buf) {
  if (buf.length < 0x40 || buf.readUInt16LE(0) !== 0x5a4d) throw new Error('not a PE file (missing MZ)');
  const pe = buf.readUInt32LE(0x3c);
  if (buf.toString('ascii', pe, pe + 4) !== 'PE\0\0') throw new Error('not a PE file (missing PE signature)');
  const machine = buf.readUInt16LE(pe + 4);
  const sectionCount = buf.readUInt16LE(pe + 6);
  const sizeOfOptional = buf.readUInt16LE(pe + 20);
  const optional = pe + 24;
  const magic = buf.readUInt16LE(optional);
  if (magic !== 0x10b && magic !== 0x20b) throw new Error(`unsupported PE optional header magic 0x${magic.toString(16)}`);
  const pe32plus = magic === 0x20b;
  const numDirs = buf.readUInt32LE(optional + (pe32plus ? 108 : 92));
  if (numDirs < 2) return [];
  const dirBase = optional + (pe32plus ? 112 : 96);
  const importRva = buf.readUInt32LE(dirBase + 8);
  if (!importRva) return [];
  const sections = [];
  const secStart = optional + sizeOfOptional;
  for (let i = 0; i < sectionCount; i++) sections.push(secStart + i * 40);
  const at = rvaToOffset(buf, pe, optional, sections, importRva);
  if (at < 0) throw new Error('PE import directory is outside the image');
  const out = new Set();
  for (let pos = at; pos + 20 <= buf.length; pos += 20) {
    const nameRva = buf.readUInt32LE(pos + 12);
    if (!nameRva) break;
    const off = rvaToOffset(buf, pe, optional, sections, nameRva);
    const name = cstring(buf, off);
    if (name) out.add(name);
  }
  void machine;
  return [...out].sort();
}

const WIN_ALLOW = [
  /^api-ms-win-.*\.dll$/i,
  /^ext-ms-win-.*\.dll$/i,
  /^kernel32\.dll$/i,
  /^kernelbase\.dll$/i,
  /^ntdll\.dll$/i,
  /^ucrtbase\.dll$/i,
  /^msvcrt\.dll$/i,
  /^vcruntime\d+\.dll$/i,
  /^user32\.dll$/i,
  /^gdi32\.dll$/i,
  /^shell32\.dll$/i,
  /^ws2_32\.dll$/i,
  /^advapi32\.dll$/i,
  /^ole32\.dll$/i,
  /^oleaut32\.dll$/i,
  /^comctl32\.dll$/i,
  /^comdlg32\.dll$/i,
  /^shlwapi\.dll$/i,
  /^rpcrt4\.dll$/i,
];

const ELF_ALLOW = [
  /^libc\.so\.\d+$/,
  /^libm\.so\.\d+$/,
  /^libdl\.so\.\d+$/,
  /^libpthread\.so\.\d+$/,
  /^librt\.so\.\d+$/,
  /^libgcc_s\.so\.\d+$/,
  /^ld-linux.*\.so\.\d+$/,
  /^linux-vdso\.so\.\d+$/,
];

function isAllowed(list, name) {
  return list.some((re) => re.test(name));
}

/** Check one host binary; returns { kind, deps, bad }. */
export function checkHostDeps(file) {
  const buf = readFileSync(file);
  if (buf.length >= 2 && buf.readUInt16LE(0) === 0x5a4d) {
    const deps = peImports(buf);
    return { kind: 'pe', deps, bad: deps.filter((d) => !isAllowed(WIN_ALLOW, d)) };
  }
  if (buf.length >= 4 && buf[0] === 0x7f && buf.toString('ascii', 1, 4) === 'ELF') {
    let text = '';
    try {
      text = execFileSync('readelf', ['-d', file], { encoding: 'utf8' });
    } catch {
      throw new Error(`cannot run readelf to inspect ${file}`);
    }
    const deps = [...text.matchAll(/\(NEEDED\)\s+Shared library: \[([^\]]+)\]/g)].map((m) => m[1]).sort();
    return { kind: 'elf', deps, bad: deps.filter((d) => !isAllowed(ELF_ALLOW, d)) };
  }
  throw new Error(`${basename(file)} is neither PE nor ELF`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('usage: node tools/check-deps.mjs <host> [...]');
    process.exit(2);
  }
  let bad = 0;
  for (const f of files) {
    try {
      const r = checkHostDeps(f);
      console.log(`${f}: ${r.kind} imports ${r.deps.join(', ') || '(none)'}`);
      for (const d of r.bad) {
        console.error(`  FAIL: unexpected dependency ${d}`);
        bad++;
      }
    } catch (e) {
      console.error(`FAIL: ${f}: ${e.message}`);
      bad++;
    }
  }
  if (bad) process.exit(1);
  console.log('deps ok');
}
