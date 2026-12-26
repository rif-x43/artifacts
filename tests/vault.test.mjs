import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEnvelope } from '../scripts/build.mjs';
import { BadFile, open, seal, suggestPassphrase, toSecret, WrongPassphrase } from '../shared/vault.js';

const data = { members: [{ name: 'Fake Person ঢাকা', phone: '000-FAKE' }] };
const secret = await toSecret('fake test passphrase');
const file = await seal(data, secret, 'demo/one');

test('data survives a round trip and the build accepts the file', async () => {
  assert.deepEqual(await open(JSON.parse(JSON.stringify(file)), secret, 'demo/one'), data);
  assert.deepEqual(checkEnvelope(JSON.stringify(file)), []);
});

test('nothing readable is left in the file', () => {
  const bytes = Buffer.from(file.data, 'base64').toString('latin1');
  for (const word of ['Fake', 'FAKE', 'members', 'phone']) {
    assert.ok(!JSON.stringify(file).includes(word) && !bytes.includes(word), word);
  }
});

test('a wrong passphrase, another artifact or an altered file does not open', async () => {
  await assert.rejects(open(file, await toSecret('fake test passphrasE'), 'demo/one'), WrongPassphrase);
  await assert.rejects(open(file, secret, 'demo/two'), WrongPassphrase);
  await assert.rejects(open({ ...file, data: `AAAA${file.data.slice(4)}` }, secret, 'demo/one'), WrongPassphrase);
  await assert.rejects(open({ ...file, iterations: 1000 }, secret, 'demo/one'), BadFile);
  await assert.rejects(open({ members: [] }, secret, 'demo/one'), BadFile);
});

test('every save uses a new salt and IV', async () => {
  const again = await seal(data, secret, 'demo/one');
  for (const key of ['salt', 'iv', 'data']) assert.notEqual(again[key], file[key]);
});

test('file size does not show the number of members', async () => {
  const many = { members: Array(8).fill(data.members[0]) };
  assert.equal((await seal(many, secret, 'demo/one')).data.length, file.data.length);
});

test('suggested passphrases are long and differ', () => {
  assert.match(suggestPassphrase(), /^([a-z]{4}-){3}[a-z]{4}$/);
  assert.notEqual(suggestPassphrase(), suggestPassphrase());
});
