#!/usr/bin/env node
// Verify that all README.md files, PR commit messages, and PR titles contain no CJK characters.
// Zero external dependencies (Node 24+ built-ins only).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CJK_RE = /[\u2e80-\u2eff\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/u;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist-plugin']);

function walkReadmes(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkReadmes(full, out);
    else if (entry.isFile() && entry.name === 'README.md') out.push(full);
  }
  return out;
}

const args = process.argv.slice(2);
let commitRange = null;
let prTitle = process.env.PR_TITLE ?? null;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--commits' && args[i + 1]) {
    commitRange = args[++i];
  } else if (args[i] === '--pr-title' && args[i + 1]) {
    prTitle = args[++i];
  }
}

const failures = [];
const root = process.cwd();

for (const file of walkReadmes(root).sort()) {
  const rel = path.relative(root, file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  for (let idx = 0; idx < lines.length; idx += 1) {
    if (CJK_RE.test(lines[idx])) {
      failures.push(`${rel}:${idx + 1}: README.md must be in English (move Chinese text to README.zh-CN.md)`);
    }
  }
}

if (prTitle !== null && CJK_RE.test(prTitle)) {
  failures.push(`PR title contains CJK characters and must be in English: ${JSON.stringify(prTitle)}`);
}

if (commitRange) {
  const raw = execFileSync('git', ['log', '--format=%H%x1f%B%x1e', commitRange], { encoding: 'utf8' });
  for (const record of raw.split('\x1e')) {
    if (!record.trim()) continue;
    const sep = record.indexOf('\x1f');
    if (sep < 0) continue;
    const sha = record.slice(0, sep).trim();
    const msg = record.slice(sep + 1).trim();
    if (CJK_RE.test(msg)) {
      const subject = msg.split('\n')[0] ?? '';
      failures.push(`commit ${sha.slice(0, 10)} contains CJK characters and must be in English: ${JSON.stringify(subject)}`);
    }
  }
}

if (failures.length) {
  console.error('English convention check failed:');
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}

console.log('English convention check passed.');
