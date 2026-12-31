#!/usr/bin/env node
/**
 * @file Depoda gizli değer taraması (Devre §117 güvenlik kapısı).
 * Bilinen anahtar biçimlerini ve .env dosyalarını yakalar. Çıktı konumları
 * gösterir ama gizli değerin kendisini göstermez.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', '.pio', 'dist', 'build']);
const SKIP_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.wasm', '.onnx', '.bin', '.stl', '.pdf', '.ico']);

const PATTERNS = [
  { name: 'özel anahtar bloğu', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'OpenAI stil anahtar', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'Google API anahtarı', re: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
];

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) {
      const ext = entry.name.slice(entry.name.lastIndexOf('.')).toLowerCase();
      if (!SKIP_EXT.has(ext)) yield full;
    }
  }
}

let findings = 0;
// 1) .env dosyaları (örnek hariç)
for (const name of ['.env', '.env.local', '.env.production']) {
  if (existsSync(join(ROOT, name))) {
    console.error(`GİZLİ DOSYA: ${name} depoda bulunmamalı (gitignore'a ekleyin, içeriği paylaşmayın).`);
    findings += 1;
  }
}
// 2) İçerik taraması
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file);
  if (rel.endsWith('.env.example')) continue;
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    for (const p of PATTERNS) {
      if (p.re.test(line)) {
        console.error(`GİZLİ BULUNDU [${p.name}]: ${rel}:${idx + 1}`);
        findings += 1;
      }
    }
  });
}
if (findings > 0) {
  console.error(`\n${findings} gizli değer bulgusu — release kapısı kapalıdır.`);
  process.exit(1);
}
console.log('Gizli değer taraması temiz.');
