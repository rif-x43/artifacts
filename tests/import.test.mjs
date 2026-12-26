import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addStandIn, build } from '../scripts/build.mjs';
import { checkImport } from '../scripts/check-import.mjs';

function source(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'import-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  return dir;
}

test('features that need Claude are reported, however they are asked for', (t) => {
  for (const [code, what] of [
    ['await claude.use("sample")', /asks Claude/], ["window.claude?.use?.('db')", /shared data \(db\)/], ['claude.use(`mcp`)', /connectors/],
    ['window.claude.complete("hi")', /asks Claude/], ['fetch("https://api.anthropic.com/v1")', /asks Claude/],
    ['window.storage.get("x")', /shared data/], ['claude.use("newthing")', /unknown Claude feature \(newthing\)/],
  ]) assert.match(checkImport(source(t, { 'index.html': `<script>${code}</script>` })).breaks.join(), what, code);
});

test('plain pages, and pages that only save files, are fine', (t) => {
  assert.deepEqual(checkImport(source(t, { 'index.html': '<script>window.claude.use("downloads");localStorage.getItem("a")</script>' })).breaks, []);
});

test('personal data and missing files are pointed out without repeating them', (t) => {
  const { look } = checkImport(source(t, { 'index.html': '<img src="a.png"><img src="/b.png">\nfake.person@mail.test 01700000000' }));
  assert.equal(look.length, 4);
  assert.doesNotMatch(look.join(), /fake\.person|01700/);
});

test('pages that save files through Claude get the stand-in first, others do not', (t) => {
  const meta = JSON.stringify({ title: 'T', description: 'D', category: 'Study', date: '2026-01-02', protected: false });
  const dir = source(t, {
    'a/meta.json': meta, 'a/source/index.html': '<!DOCTYPE html><html><head><title>x</title></head><body><script src="a.js"></script></body></html>',
    'a/source/a.js': 'window.claude?.use?.("downloads")', 'b/meta.json': meta, 'b/source/index.html': '<!DOCTYPE html><title>x</title>',
  });
  const out = path.join(dir, '_out');
  build({ artifactsDir: dir, out });
  assert.match(fs.readFileSync(path.join(out, 'a/index.html'), 'utf8'), /<head><script src="\.\.\/shared\/claude-outside\.js"><\/script><title>/);
  assert.doesNotMatch(fs.readFileSync(path.join(out, 'b/index.html'), 'utf8'), /claude-outside/);
  assert.match(addStandIn('<!DOCTYPE html><header>x</header>', ''), /^<!DOCTYPE html><script/);
});
