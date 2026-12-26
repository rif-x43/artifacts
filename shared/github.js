// Reads and saves files in this site's GitHub repo, for one-click save on the team pages.
import { toBase64 } from './vault.js';

const CONTENTS = 'https://api.github.com/repos/rif-x43/artifacts/contents/';
// A preview on this computer must never touch the real repo.
export const LIVE = location.origin === 'https://rif-x43.github.io';

// Shas of files this page made. Finding one on GitHub means an earlier save arrived, not that someone else edited.
export const ours = new Set();

export class SaveProblem extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'key', 'newer' or 'other'
  }
}

// Git's own name for a file with these bytes. GitHub asks for it to know which version is being replaced.
export async function blobSha(bytes) {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', all)), (b) => b.toString(16).padStart(2, '0')).join('');
}

const auth = (key) => (key ? { Authorization: `Bearer ${key}` } : {});

// The newest copy of a file, which can be minutes ahead of the site. Null if there is none.
export async function newest(path, key) {
  const response = await fetch(`${CONTENTS}${path}?ref=main`, {
    headers: { Accept: 'application/vnd.github.raw+json', ...auth(key) }, cache: 'no-store', signal: AbortSignal.timeout(key ? 20000 : 4000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  return new Uint8Array(await response.arrayBuffer());
}

// Saves a file over the version named by base, or as a new file if base is null. Returns the new version's sha.
export async function upload(path, bytes, base, key) {
  const sha = await blobSha(bytes);
  const put = (over) => fetch(CONTENTS + path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...auth(key) },
    body: JSON.stringify({ message: `Update ${path.split('/').pop()}`, branch: 'main', content: toBase64(bytes), ...(over ? { sha: over } : {}) }),
    signal: AbortSignal.timeout(60000),
  });
  let response;
  try {
    ours.add(sha);
    response = await put(base);
    if (response.status === 409 || response.status === 422) {
      const bytesNow = await newest(path, key);
      const now = bytesNow && await blobSha(bytesNow);
      if (now === sha) return sha;
      if (now === base || ours.has(now)) response = await put(now);
    }
  } catch {
    throw new SaveProblem('other', 'GitHub could not be reached. Check your connection and save again.');
  }
  if (response.ok) return sha;
  if (response.status === 401) throw new SaveProblem('key', 'GitHub does not accept this key. It may have expired.');
  if (response.status === 403 || response.status === 404) throw new SaveProblem('key', 'This key cannot save to the artifacts repo.');
  if (response.status === 409 || response.status === 422) throw new SaveProblem('newer', 'This team was changed somewhere else. Refresh to get the newest version.');
  throw new SaveProblem('other', 'GitHub had a problem. Try again in a moment.');
}
