import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addBackButton, build, checkEnvelope, checkMeta, findArtifacts, renderCard } from '../scripts/build.mjs';

const FIXTURES = path.resolve('tests/fixtures/artifacts');
const meta = { title: 'T', description: 'D', category: 'Study', date: '2026-01-02', protected: false };
const b64 = (n) => Buffer.alloc(n, 7).toString('base64');
const envelope = { v: 1, cipher: 'AES-GCM', kdf: 'PBKDF2-SHA256', iterations: 600000, salt: b64(16), iv: b64(12), data: b64(64) };

function tree(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'artifacts-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
  }
  return dir;
}
const errorsFor = (t, files) => findArtifacts(tree(t, files)).errors.join('\n');

test('builds the fixtures into a working site', (t) => {
  const out = path.join(tree(t, {}), 'site');
  build({ artifactsDir: FIXTURES, out });
  const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(home, /href="port-notes\/"/);
  assert.match(home, /data-nested hidden>\s*<h2><a href="sample-team\/alpha\/"/);
  assert.match(home, /data-filter="CTF"/);
  assert.doesNotMatch(home, /data-filter="Hackathon"/, 'empty categories are hidden');
  assert.doesNotMatch(home, /\{\{/);
  for (const [, ref] of home.matchAll(/(?:href|src)="((?:hub|shared)\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(out, ref.split('?')[0])), `${ref} exists`);
  }
  assert.match(fs.readFileSync(path.join(out, 'sample-team/alpha/index.html'), 'utf8'), /href="\.\.\/\.\.\/">.*Back to hub/s);
  assert.doesNotMatch(fs.readFileSync(path.join(FIXTURES, 'port-notes/source/index.html'), 'utf8'), /Back to hub/);
});

test('an empty hub still builds', (t) => {
  const dir = tree(t, {});
  build({ artifactsDir: path.join(dir, 'none'), out: path.join(dir, 'site') });
  assert.match(fs.readFileSync(path.join(dir, 'site/index.html'), 'utf8'), /data-empty/);
});

test('an artifact without a date comes after the dated ones and shows none', (t) => {
  const { date, ...undated } = meta;
  const files = { 'a/meta.json': { ...undated, title: 'A' }, 'b/meta.json': meta };
  for (const slug of ['a', 'b']) files[`${slug}/source/index.html`] = '<p>x</p>';
  const { artifacts, errors } = findArtifacts(tree(t, files));
  assert.deepEqual(errors, []);
  assert.deepEqual(artifacts.map((a) => a.slug), ['b', 'a']);
  assert.doesNotMatch(renderCard(artifacts[1]), /<time|undefined/);
});

test('a failed build leaves the previous site alone', (t) => {
  const dir = tree(t, { 'a/x/meta.json': '{', 'site/index.html': 'old' });
  assert.throws(() => build({ artifactsDir: path.join(dir, 'a'), out: path.join(dir, 'site') }), /Build stopped/);
  assert.equal(fs.readFileSync(path.join(dir, 'site/index.html'), 'utf8'), 'old');
});

test('meta.json is checked', () => {
  assert.deepEqual(checkMeta(meta), []);
  assert.deepEqual(checkMeta({ ...meta, claudeUrl: '' }), []);
  assert.deepEqual(checkMeta({ ...meta, date: undefined }), [], 'the date can be left out');
  for (const bad of [{ title: ' ' }, { description: 3 }, { category: 'Misc' }, { date: '2026-02-30' }, { date: '1/2/26' },
    { protected: 'yes' }, { claudeUrl: 'javascript:alert(1)' }, { claudeUrl: 'https://claude.ai.evil.test/x' }, { phone: '1' }]) {
    assert.equal(checkMeta({ ...meta, ...bad }).length, 1, JSON.stringify(bad));
  }
  assert.equal(checkMeta(null).length, 1);
});

test('text from meta.json is escaped', () => {
  const html = renderCard({ ...meta, title: '<img src=x>"', slug: 'x', source: 's', parent: null });
  assert.doesNotMatch(html, /<img/);
});

test('folder problems are reported', (t) => {
  assert.match(errorsFor(t, { 'a/source/index.html': 'x' }), /no meta\.json/);
  assert.match(errorsFor(t, { 'a/meta.json': meta }), /needs source\/index\.html/);
  assert.match(errorsFor(t, { 'My Page/meta.json': meta }), /lowercase/);
  assert.match(errorsFor(t, { 'shared/meta.json': meta }), /used by the site/);
  assert.match(errorsFor(t, { 'a/meta.json': meta, 'a/source/index.html': 'x', 'a/source/b/c.js': '', 'a/b/meta.json': meta }), /clashes/);
  assert.equal(errorsFor(t, { 'a/meta.json': { ...meta, claudeUrl: 'https://claude.ai/x' } }), '');
});

test('a protected artifact only builds with encrypted data', (t) => {
  const base = { 'a/meta.json': { ...meta, protected: true }, 'a/source/index.html': 'x' };
  assert.equal(errorsFor(t, base), '', 'first use: no data file yet');
  assert.equal(errorsFor(t, { ...base, 'a/source/a.enc.json': envelope }), '');
  assert.match(errorsFor(t, { ...base, 'a/source/a.enc.json': { members: [] } }), /not an encrypted file/);
  assert.match(errorsFor(t, { ...base, 'a/source/b.enc.json': envelope }), /named exactly a\.enc\.json/, 'uploaded to the wrong team');
  assert.match(errorsFor(t, { ...base, 'a/source/team.json': { members: [] } }), /not allowed/);
  assert.match(errorsFor(t, { ...base, 'a/source/a.enc (1).json': envelope }), /not allowed/);
  assert.match(errorsFor(t, { ...base, 'a/source/deep/notes.txt': 'x' }), /not allowed/);
});

test('a protected artifact can have a public PNG logo named after its folder', (t) => {
  const m = { ...meta, protected: true };
  const png = '\x89PNG';
  const page = '<!-- site-header --><!-- logo -->';
  assert.match(errorsFor(t, { 'a/meta.json': m, 'a/source/index.html': page, 'a/source/a-logo.png': png }), /not a PNG/);
  assert.match(errorsFor(t, { 'a/meta.json': m, 'a/source/index.html': page, 'a/source/b-logo.png': png }), /public logo a-logo\.png/);
  const dir = tree(t, { 'a/meta.json': m, 'a/source/index.html': page });
  fs.writeFileSync(path.join(dir, 'a/source/a-logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
  build({ artifactsDir: dir, out: path.join(dir, '_out') });
  assert.match(fs.readFileSync(path.join(dir, '_out/a/index.html'), 'utf8'), /src="a-logo\.png"/);
  assert.match(fs.readFileSync(path.join(dir, '_out/index.html'), 'utf8'), /src="a\/a-logo\.png"/);
});

test('weak or altered encrypted files are rejected', () => {
  assert.deepEqual(checkEnvelope(JSON.stringify(envelope)), []);
  for (const bad of [{ iterations: 1000 }, { salt: b64(8) }, { iv: b64(16) }, { data: '' }, { data: 'plain text!' }, { name: 'x' }, { cipher: 'none' }]) {
    assert.equal(checkEnvelope(JSON.stringify({ ...envelope, ...bad })).length, 1, JSON.stringify(bad));
  }
  assert.equal(checkEnvelope('nope').length, 1);
});

test('the back button goes before the last </body>', () => {
  const html = addBackButton('<body><script>"</body>"</script>hi</BODY></html>', '../');
  assert.ok(html.indexOf('Back to hub') > html.indexOf('hi'));
  assert.match(addBackButton('<p>fragment', '../'), /fragment[\s\S]*Back to hub/);
});

test('a site page takes its title and id from its folder, escaped', (t) => {
  const page = '<title>{{title}}</title><!-- site-header --><main data-id="{{id}}">';
  const dir = tree(t, { 'a/meta.json': { ...meta, title: 'A <b>' }, 'a/source/index.html': page });
  build({ artifactsDir: dir, out: path.join(dir, '_out') });
  const html = fs.readFileSync(path.join(dir, '_out/a/index.html'), 'utf8');
  assert.match(html, /<title>A &lt;b&gt;<\/title>/);
  assert.match(html, /data-id="a"/);
});

test('the real artifacts build, with Team Data listing its teams', (t) => {
  const out = path.join(tree(t, {}), 'site');
  build({ out });
  const parent = fs.readFileSync(path.join(out, 'team-data/index.html'), 'utf8');
  assert.match(parent, /<a href="ctf\/"/);
  assert.match(parent, /<a href="hackathon\/"/);
  assert.doesNotMatch(parent, /github\.com/);
  assert.doesNotMatch(parent, /<!-- |\{\{|Back to hub/);
  for (const page of ['team-data', 'team-data/ctf', 'team-data/hackathon']) {
    const html = fs.readFileSync(path.join(out, page, 'index.html'), 'utf8');
    for (const [, ref] of html.matchAll(/(?:href|src)="(\.\.\/[^"]*)"/g)) {
      assert.ok(fs.existsSync(path.join(out, page, ref.split('?')[0])), `${page}: ${ref} exists`);
    }
  }
});

test('every script and style of the site carries the same version, and nothing else does', (t) => {
  const out = path.join(tree(t, {}), 'site');
  build({ out });
  const versions = new Set();
  for (const page of ['index.html', 'team-data/index.html', 'team-data/ctf/index.html']) {
    const html = fs.readFileSync(path.join(out, page), 'utf8');
    for (const [, ref] of html.matchAll(/(?:src|href)="([^"]*(?:shared|hub)\/[^"]*\.(?:js|css)[^"]*)"/g)) versions.add(ref.split('?v=')[1]);
  }
  for (const dir of ['shared', 'hub']) {
    for (const file of fs.readdirSync(path.join(out, dir)).filter((f) => f.endsWith('.js'))) {
      const js = fs.readFileSync(path.join(out, dir, file), 'utf8');
      for (const [, ref] of js.matchAll(/^import .* from '([^']+)'/gm)) versions.add(ref.split('?v=')[1]);
    }
  }
  assert.equal(versions.size, 1);
  assert.match([...versions][0], /^[0-9a-f]{10}$/);
});

test('site pages link back to their parent page, or to the home page', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'artifacts-back-'));
  const dir = path.join(root, 'artifacts');
  const add = (slug, title, hosted) => {
    const folder = path.join(dir, slug);
    fs.mkdirSync(hosted ? path.join(folder, 'source') : folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'meta.json'), JSON.stringify({ title, description: 'Test', category: 'Tools', protected: false, ...(hosted ? {} : { claudeUrl: 'https://claude.ai/artifact/test' }) }));
    if (hosted) fs.writeFileSync(path.join(folder, 'source', 'index.html'), '<!-- site-header --><main></main>');
  };
  add('top', 'Top & Co', true);
  add('top/child', 'Child', true);
  add('linked', 'Linked', false);
  add('linked/child', 'Other child', true);
  const out = path.join(root, 'out');
  build({ artifactsDir: dir, out });
  const page = (slug) => fs.readFileSync(path.join(out, slug, 'index.html'), 'utf8');
  assert.match(page('top'), /class="back plain" href="\.\.\/">.*All artifacts<\/a>/);
  assert.match(page('top/child'), /class="back plain" href="\.\.\/">.*Top &amp; Co<\/a>/);
  assert.match(page('linked/child'), /class="back plain" href="\.\.\/\.\.\/">.*All artifacts<\/a>/);
  assert.doesNotMatch(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), /class="back/);
  fs.rmSync(root, { recursive: true });
});
