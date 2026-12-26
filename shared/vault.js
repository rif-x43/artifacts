// Encrypts and decrypts the data of any protected artifact. Runs in the browser and in the tests.
// Nothing here stores or logs a passphrase or decrypted data.
export const MIN_PASSPHRASE = 8;
const ITERATIONS = 600000;
const MAX_ITERATIONS = 10000000;
const BLOCK = 16384; // data is padded to a multiple of this, so file size says little about its contents

export class WrongPassphrase extends Error {}
export class BadFile extends Error {}

const encoder = new TextEncoder();

export function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

function fromBase64(text) {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    throw new BadFile('not base64');
  }
}

// Turns a typed passphrase into a key object that cannot be read back, so the text need not be kept.
export function toSecret(passphrase) {
  return crypto.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
}

const deriveKey = (secret, salt, iterations, use) =>
  crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, secret, { name: 'AES-GCM', length: 256 }, false, [use]);

// The artifact's id is sealed in, so one artifact's file cannot be opened as another's.
const settings = (iv, id) => ({ name: 'AES-GCM', iv, additionalData: encoder.encode(`artifacts/${id}`) });

function pad(bytes) {
  const padded = new Uint8Array(Math.ceil((bytes.length + 4) / BLOCK) * BLOCK);
  new DataView(padded.buffer).setUint32(0, bytes.length);
  padded.set(bytes, 4);
  return padded;
}

export async function seal(data, secret, id) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(secret, salt, ITERATIONS, 'encrypt');
  const sealed = await crypto.subtle.encrypt(settings(iv, id), key, pad(encoder.encode(JSON.stringify(data))));
  return {
    v: 1,
    cipher: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(sealed)),
  };
}

export async function open(file, secret, id) {
  const valid = file?.v === 1 && file.cipher === 'AES-GCM' && file.kdf === 'PBKDF2-SHA256'
    && file.iterations >= ITERATIONS && file.iterations <= MAX_ITERATIONS;
  if (!valid) throw new BadFile('not an encrypted file');
  const key = await deriveKey(secret, fromBase64(file.salt), file.iterations, 'decrypt');
  let bytes;
  try {
    bytes = new Uint8Array(await crypto.subtle.decrypt(settings(fromBase64(file.iv), id), key, fromBase64(file.data)));
  } catch (e) {
    if (e instanceof BadFile) throw e;
    throw new WrongPassphrase();
  }
  const length = new DataView(bytes.buffer).getUint32(0);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length)));
}

// An optional ready-made passphrase of eight random syllable pairs, about 50 bits.
export function suggestPassphrase() {
  const pick = (letters) => {
    const limit = 256 - (256 % letters.length);
    let byte;
    do [byte] = crypto.getRandomValues(new Uint8Array(1)); while (byte >= limit);
    return letters[byte % letters.length];
  };
  const pair = () => pick('bdfghjkmnprstvwz') + pick('aeiou');
  return Array.from({ length: 4 }, () => pair() + pair()).join('-');
}
