// Builds the site from artifacts/**/meta.json. No packages, no passphrases.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CATEGORIES = ['Team', 'CTF', 'Hackathon', 'CP', 'Study', 'Tools'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIELDS = ['title', 'description', 'category', 'date', 'protected', 'claudeUrl'];
const RESERVED = ['hub', 'shared'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
// Page code allowed beside a protected artifact's encrypted data. Anything else stops the build.
const PAGE_FILE = /\.(html|css|js|mjs|svg|woff2)$/i;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function isClaudeUrl(value) {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === 'https:' && /(^|\.)claude\.(ai|site)$/.test(hostname);
  } catch {
    return false;
  }
}

export function checkMeta(meta) {
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) return ['must be a JSON object'];
  const errors = [];
  for (const key of Object.keys(meta)) {
    if (!FIELDS.includes(key)) errors.push(`unknown field "${key}" (meta.json is public, so only known fields are allowed)`);
  }
  for (const key of ['title', 'description']) {
    if (typeof meta[key] !== 'string' || !meta[key].trim()) errors.push(`"${key}" must be text`);
  }
  if (!CATEGORIES.includes(meta.category)) errors.push(`"category" must be one of ${CATEGORIES.join(', ')}`);
  if (![undefined, ''].includes(meta.date) && (typeof meta.date !== 'string' || !isRealDate(meta.date))) errors.push('"date" must be a real date like 2026-12-26');
  if (typeof meta.protected !== 'boolean') errors.push('"protected" must be true or false');
  if (meta.claudeUrl && !isClaudeUrl(meta.claudeUrl)) errors.push('"claudeUrl" must be an https link on claude.ai or claude.site');
  return errors;
}

const byteLength = (value) =>
  typeof value === 'string' && value && BASE64.test(value) ? Buffer.from(value, 'base64').length : 0;

export function checkEnvelope(text) {
  let e;
  try {
    e = JSON.parse(text);
  } catch {
    return ['is not JSON'];
  }
  if (e === null || typeof e !== 'object' || Array.isArray(e)) return ['is not an encrypted file'];
  const known = ['v', 'cipher', 'kdf', 'iterations', 'salt', 'iv', 'data'];
  const extra = Object.keys(e).filter((k) => !known.includes(k));
  const errors = [];
  if (extra.length) errors.push('has fields that are not part of an encrypted file');
  if (e.v !== 1 || e.cipher !== 'AES-GCM' || e.kdf !== 'PBKDF2-SHA256') errors.push('is not an encrypted file');
  if (!Number.isInteger(e.iterations) || e.iterations < 600000) errors.push('must use at least 600000 iterations');
  if (byteLength(e.salt) < 16) errors.push('needs a salt of at least 16 bytes');
  if (byteLength(e.iv) !== 12) errors.push('needs a 12-byte IV');
  if (byteLength(e.data) <= 16) errors.push('has no encrypted data');
  return errors;
}

const listFiles = (dir) =>
  fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => !f.isDirectory())
    .map((f) => path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join('/'));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const logoFile = (slug) => `${slug.split('/').pop()}-logo.png`;

// Both files are named after their folder, so one uploaded to the wrong team stops the build.
// The logo is public. Everything else about a team belongs in the encrypted file.
function checkProtected(sourceDir, folder) {
  const dataFile = `${folder}.enc.json`;
  const errors = [];
  for (const file of listFiles(sourceDir)) {
    if (PAGE_FILE.test(file)) continue;
    if (file === logoFile(folder)) {
      const bytes = fs.readFileSync(path.join(sourceDir, file));
      if (!bytes.subarray(0, 8).equals(PNG)) errors.push(`source/${file} is not a PNG image`);
      if (bytes.length > 1000000) errors.push(`source/${file} is larger than 1 MB`);
      continue;
    }
    if (file !== dataFile) {
      errors.push(`source/${file} is not allowed in a protected artifact. Its encrypted data must be named exactly ${dataFile}, and its public logo ${logoFile(folder)}`);
      continue;
    }
    for (const e of checkEnvelope(fs.readFileSync(path.join(sourceDir, file), 'utf8'))) errors.push(`source/${file} ${e}`);
  }
  return errors;
}

export function findArtifacts(dir) {
  const found = [];
  const errors = [];
  const walk = (current, slug, parent) => {
    const metaPath = path.join(current, 'meta.json');
    const source = path.join(current, 'source');
    const hasSource = fs.existsSync(source);
    const fail = (message) => errors.push(`artifacts/${slug}: ${message}`);
    let self = parent;

    if (slug && fs.existsSync(metaPath)) {
      let meta;
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      } catch (e) {
        fail(`meta.json is not valid JSON (${e.message})`);
      }
      if (meta !== undefined) {
        const problems = checkMeta(meta);
        problems.forEach((p) => fail(`meta.json: ${p}`));
        const hosted = fs.existsSync(path.join(source, 'index.html'));
        if (!hosted && hasSource) fail('source/ has no index.html');
        if (!hosted && !hasSource && !meta?.claudeUrl) fail('needs source/index.html, or a claudeUrl to link to');
        if (hasSource && meta?.protected === true) checkProtected(source, slug.split('/').pop()).forEach(fail);
        if (!problems.length) {
          const logo = meta.protected && hosted && fs.existsSync(path.join(source, logoFile(slug))) ? logoFile(slug) : null;
          self = { ...meta, slug, source: hosted ? source : null, parent, logo };
          found.push(self);
        }
      }
    } else if (slug && hasSource) {
      fail('has a source folder but no meta.json');
    }

    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'source') continue;
      const child = slug ? `${slug}/${entry.name}` : entry.name;
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.name)) {
        errors.push(`artifacts/${child}: folder names use lowercase letters, digits and hyphens only`);
      } else if (!slug && RESERVED.includes(entry.name)) {
        errors.push(`artifacts/${child}: this name is used by the site itself`);
      } else if (hasSource && fs.existsSync(path.join(source, entry.name))) {
        errors.push(`artifacts/${child}: clashes with ${slug}/source/${entry.name}`);
      } else {
        walk(path.join(current, entry.name), child, self);
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir, '', null);
  found.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title));
  return { artifacts: found, errors };
}

const LOCK =
  '<svg class="lock" viewBox="0 0 16 16" width="16" height="16" role="img" aria-label="Protected"><path fill="currentColor" d="M3 7h10v8H3z"/><path fill="none" stroke="currentColor" stroke-width="1.8" d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>';

// Pass the parent's slug to list a nested artifact on its parent's own page.
export function renderCard(a, within = '') {
  const e = escapeHtml;
  const href = a.source ? `${within ? a.slug.slice(within.length + 1) : a.slug}/` : a.claudeUrl;
  const search = [a.title, a.description, a.category, a.parent?.title ?? ''].join(' ').toLowerCase();
  const nested = a.parent && !within;
  const claude = a.claudeUrl && a.source
    ? `<a class="claude" href="${e(a.claudeUrl)}" rel="noopener">Open in Claude<span class="sr">: ${e(a.title)}</span></a>` : '';
  const date = a.date ? `<time datetime="${e(a.date)}">${formatDate(a.date)}</time>` : '';
  const place = nested ? `In ${a.parent.title}` : a.category;
  return `<li class="card" data-category="${e(a.category)}" data-search="${e(search)}"${nested ? ' data-nested hidden' : ''}>
  <h2>${a.logo ? `<img class="logo" src="${e(href + a.logo)}" alt="">` : ''}<a href="${e(href)}" data-scramble>${e(a.title)}</a>${a.protected ? LOCK : ''}</h2>
  <p>${e(a.description)}</p>
  <div class="meta"><span>${e(place)}</span>${date}${claude}</div>
</li>`;
}

export function renderHome(template, artifacts) {
  const top = artifacts.filter((a) => !a.parent);
  const used = CATEGORIES.map((c) => [c, top.filter((a) => a.category === c).length]).filter(([, n]) => n);
  const chip = (value, label, n, on) =>
    `<button type="button" class="chip" data-filter="${value}" aria-pressed="${on}">${label} <span>${n}</span></button>`;
  const parts = {
    state: artifacts.length ? '' : ' data-empty',
    filters: [chip('', 'All', top.length, true), ...used.map(([c, n]) => chip(c, c, n, false))].join('\n'),
    cards: artifacts.map((a) => renderCard(a)).join('\n'),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in parts)) throw new Error(`hub/index.html: unknown placeholder {{${key}}}`);
    return parts[key];
  });
}

// The site's own pages ask for the shared head and header with comments, and take their title from meta.json.
// Imported pages have neither.
export const isSitePage = (html) => html.includes('<!-- site-header -->');

// Goes to the parent's page when there is one, and to the home page otherwise.
function backLink(artifact, hubPath) {
  let to = artifact.parent;
  while (to && !to.source) to = to.parent;
  const href = to ? '../'.repeat(artifact.slug.split('/').length - to.slug.split('/').length) : hubPath;
  return `\n<a class="back plain" href="${href}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M8 1 3 6l5 5"/></svg>${to ? escapeHtml(to.title) : 'All artifacts'}</a>`;
}

export function fillSitePage(html, hubPath, { artifact, nested = [] } = {}) {
  const partial = (name) =>
    fs.readFileSync(path.join(ROOT, 'scripts', 'partials', `${name}.html`), 'utf8').trim().replaceAll('{{hub}}', hubPath);
  const details = artifact ? { title: artifact.title, description: artifact.description, id: artifact.slug } : {};
  return html
    .replace(/\{\{(title|description|id)\}\}/g, (all, key) => (key in details ? escapeHtml(details[key]) : all))
    .replace('<!-- logo -->', () => (artifact?.logo ? `<img class="logo" src="${escapeHtml(artifact.logo)}" alt="Team logo">` : ''))
    .replace('<!-- site-head -->', () => partial('head').replaceAll('="./', '="'))
    .replace('<!-- site-header -->', () => partial('header') + (artifact ? backLink(artifact, hubPath) : ''))
    .replace('<!-- nested-cards -->', () => nested.join('\n'));
}

// The button lives in its own shadow root, so an imported page's styles and the button cannot affect each other.
export function addBackButton(html, hubPath) {
  const button = `<div style="all:initial;position:fixed;left:max(12px,env(safe-area-inset-left));bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483647"><template shadowrootmode="open"><style>
a{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;box-sizing:border-box;background:#0a0a0a;color:#fff;border:1px solid #6b6b6b;font:600 14px/1 system-ui,sans-serif;text-decoration:none}
a:hover{background:#ffc800;border-color:#ffc800;color:#0a0a0a}
a:focus-visible{outline:3px solid #ffc800;outline-offset:2px;box-shadow:0 0 0 2px #0a0a0a}
svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2}
@media print{a{display:none}}
</style><a href="${escapeHtml(hubPath)}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M8 1 3 6l5 5"/></svg>Back to hub</a></template></div>`;
  const end = html.toLowerCase().lastIndexOf('</body>');
  return end === -1 ? `${html}\n${button}\n` : `${html.slice(0, end)}${button}\n${html.slice(end)}`;
}

// Browsers reuse a saved script or style for ten minutes. Adding a version that changes with the files
// makes a normal refresh show the newest site, with no mix of old and new files.
function assetVersion(root) {
  const hash = crypto.createHash('sha256');
  for (const dir of RESERVED) {
    for (const file of listFiles(path.join(root, dir)).sort()) hash.update(file).update(fs.readFileSync(path.join(root, dir, file)));
  }
  return hash.digest('hex').slice(0, 10);
}
const versionPage = (html, v) => html.replace(/((?:src|href)="(?:\.\.\/)*(?:shared|hub)\/[\w./-]+\.(?:js|css))"/g, `$1?v=${v}"`);
const versionScript = (js, v) => js.replace(/(\bfrom\s+'\.{1,2}\/[\w./-]+\.js)'/g, `$1?v=${v}'`);

// Pages that save files through Claude get a stand-in that saves through the browser instead.
const savesThroughClaude = (dir) =>
  listFiles(dir).some((f) => /\.(html?|m?js)$/i.test(f) && /\bclaude\b[^]*\.\s*use\b[^]*["'`]downloads["'`]/.test(fs.readFileSync(path.join(dir, f), 'utf8')));

export function addStandIn(html, hubPath) {
  const tag = `<script src="${escapeHtml(hubPath)}shared/claude-outside.js"></script>`;
  const start = html.match(/<head(?:\s[^>]*)?>/i) ?? html.match(/<html(?:\s[^>]*)?>/i) ?? html.match(/<!doctype[^>]*>/i);
  const at = start ? start.index + start[0].length : 0;
  return `${html.slice(0, at)}${tag}${html.slice(at)}`;
}

export function build({ root = ROOT, artifactsDir = path.join(root, 'artifacts'), out = path.join(root, '_site') } = {}) {
  const { artifacts, errors } = findArtifacts(artifactsDir);
  if (errors.length) throw new Error(`Build stopped:\n- ${errors.join('\n- ')}`);

  const home = fillSitePage(renderHome(fs.readFileSync(path.join(root, 'hub', 'index.html'), 'utf8'), artifacts), './');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const dir of RESERVED) fs.cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
  fs.rmSync(path.join(out, 'hub', 'index.html'));
  const version = assetVersion(root);
  for (const dir of RESERVED) {
    for (const file of listFiles(path.join(out, dir)).filter((f) => f.endsWith('.js'))) {
      const script = path.join(out, dir, file);
      fs.writeFileSync(script, versionScript(fs.readFileSync(script, 'utf8'), version));
    }
  }
  fs.writeFileSync(path.join(out, 'index.html'), versionPage(home, version));

  for (const a of artifacts) {
    if (!a.source) continue;
    const target = path.join(out, ...a.slug.split('/'));
    fs.cpSync(a.source, target, { recursive: true });
    const standIn = savesThroughClaude(a.source);
    for (const file of listFiles(a.source)) {
      if (!/\.html?$/i.test(file)) continue;
      const depth = a.slug.split('/').length + file.split('/').length - 1;
      const page = path.join(target, file);
      const html = fs.readFileSync(page, 'utf8');
      const hubPath = '../'.repeat(depth);
      const nested = artifacts.filter((n) => n.parent === a).map((n) => renderCard(n, a.slug));
      const imported = () => addBackButton(standIn ? addStandIn(html, hubPath) : html, hubPath);
      fs.writeFileSync(page, isSitePage(html) ? versionPage(fillSitePage(html, hubPath, { artifact: a, nested }), version) : imported());
    }
  }
  return artifacts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const artifacts = build();
    console.log(`Built _site with ${artifacts.length} artifact${artifacts.length === 1 ? '' : 's'}.`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
