// Reports what an imported artifact needs that this site cannot give it. Usage: npm run check-import -- <slug>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ARTIFACTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'artifacts');
const TEXT = /\.(html?|m?js|css|json|svg|csv|txt|md)$/i;

// Features a page asks Claude for by name, and what is lost without them.
const FEATURES = {
  sample: 'asks Claude for answers', dictation: 'turns speech into text', speech: 'turns speech into text', tts: 'speaks in a Claude voice',
  db: 'keeps shared data', artifact: 'keeps shared data', self: 'keeps shared data', room: 'shows who else is here',
  assets: 'stores uploaded files', comments: 'has shared comments', user: 'knows who is viewing',
  mcp: 'uses connectors', files: 'reads project files',
};
const FINE = ['downloads', 'desktop', 'ui', 'camera', 'microphone', 'motion']; // replaced by the build, optional, or the browser's own
const OLDER = [
  [/\bclaude\s*\??\.\s*complete\b|api\.anthropic\.com/, 'asks Claude for answers'],
  [/\bwindow\s*\??\.\s*storage\b/, 'keeps shared data'],
  [/["'`(]\/_blob\//, 'uses files uploaded to Claude'],
];
const PERSONAL = [
  [/[\w.+-]+@(?!example\.)[\w-]+\.[a-z]{2,}/i, 'an email address'],
  [/(?<![\d.])(?:\+?880[ -]?|0)1[3-9]\d{2}[ -]?\d{6}(?!\d)/, 'a phone number'],
];

export function checkImport(dir) {
  const breaks = new Set();
  const look = [];
  const hosts = new Set();
  const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath, f.name)).filter((f) => TEXT.test(f));
  for (const file of files) {
    const name = path.relative(dir, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    for (const [, feature] of text.matchAll(/\bclaude\s*\??\.\s*use\s*(?:\?\.)?\(\s*["'`]([\w-]+)["'`]/g)) {
      if (!FINE.includes(feature)) breaks.add(`${FEATURES[feature] ?? 'uses an unknown Claude feature'} (${feature})`);
    }
    for (const [pattern, what] of OLDER) if (pattern.test(text)) breaks.add(what);
    text.split('\n').forEach((line, i) => {
      for (const [pattern, what] of PERSONAL) if (pattern.test(line)) look.push(`${name}:${i + 1} may contain ${what}`);
    });
    for (const [, host] of text.matchAll(/https?:\/\/([\w.-]+\.[a-z]{2,})/gi)) if (host !== 'www.w3.org') hosts.add(host);
    if (!/\.html?$/i.test(name)) continue;
    for (const [, ref] of text.matchAll(/<(?:script|link|img|source|video|audio|iframe)\b[^>]*?\s(?:src|href)=["']([^"'#?]+)/gi)) {
      if (/^([a-z]+:|\/\/)/i.test(ref)) continue;
      if (ref.startsWith('/')) look.push(`${name} loads ${ref}, which starts with / and will not be found here`);
      else if (!fs.existsSync(path.join(path.dirname(file), decodeURIComponent(ref)))) look.push(`${name} loads ${ref}, which is not in source/`);
    }
  }
  return { breaks: [...breaks], look, hosts: [...hosts].sort() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const slug = process.argv[2];
  const dir = path.join(ARTIFACTS, slug ?? '', 'source');
  if (!slug || !fs.existsSync(dir)) {
    console.error('Usage: npm run check-import -- <slug>, where artifacts/<slug>/source exists');
    process.exit(2);
  }
  const { breaks, look, hosts } = checkImport(dir);
  const list = (title, items) => console.log(items.length ? `${title}\n${items.map((i) => `  - ${i}`).join('\n')}` : `${title} none`);
  list('Will not work outside Claude:', breaks);
  list('Look at these:', look);
  list('Other sites it mentions:', hosts);
  process.exit(breaks.length ? 1 : 0);
}
