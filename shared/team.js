// A team page: unlock, copy, edit and save. Decrypted data lives only in this module's variables
// and the page itself, and lock() clears both.
import { blobSha, LIVE, newest, ours, SaveProblem, upload } from './github.js';
import { makeLogo } from './logo.js';
import { reducedMotion } from './reveals.js';
import { MIN_PASSPHRASE, open, seal, suggestPassphrase, toSecret, WrongPassphrase } from './vault.js';

const REPO = 'https://github.com/rif-x43/artifacts';
// The fields a new team starts with. Each team can add and remove its own, saved with its data.
const TEAM_FIELDS = [
  ['name', 'Team name'],
  ['institution', 'Institution'],
  ['leader', 'Team leader'],
  ['email', 'Contact email', 'email'],
];
const MEMBER_FIELDS = [
  ['name', 'Full name'],
  ['email', 'Email', 'email'],
  ['phone', 'Phone', 'tel'],
  ['studentId', 'Student ID'],
  ['department', 'Department'],
  ['semester', 'Year/semester'],
  ['shirt', 'T-shirt size'],
  ['github', 'GitHub', 'url'],
  ['linkedin', 'LinkedIn', 'url'],
  ['codeforces', 'Codeforces'],
  ['discord', 'Discord'],
];

const fieldsOf = (data) => ({ team: data?.fields?.team ?? TEAM_FIELDS, member: data?.fields?.member ?? MEMBER_FIELDS });

const main = document.querySelector('#team');
const title = main.querySelector('h1');
const id = main.dataset.id;
const fileName = `${id.split('/').pop()}.enc.json`;
const folder = `artifacts/${id}/source`;
const uploadPage = `${REPO}/upload/main/${folder}`;
const logoName = `${id.split('/').pop()}-logo.png`; // public, unlike the data
let logoSrc = main.querySelector('.logo') && logoName; // null while the team has no public logo
// Logos were first saved inside the encrypted data. One found there is kept until a public one replaces it.
const oldLogo = () => (!logoSrc && /^data:image\/(png|jpeg|webp);base64,[\w+/]+=*$/.test(team?.logo) ? team.logo : null);

let file = null; // the encrypted file, as downloaded
let base = null; // the sha of the file on GitHub that a save replaces
let secret = null; // a key object made from the passphrase, not the passphrase itself
let team = null; // decrypted data
let key = null; // the GitHub key for one-click save, if this browser has one
let keyLoading = Promise.resolve();
let edited = () => false; // whether the open form has unsaved changes

// Small DOM helpers. Text is always set as text, never as HTML.
const only = (children) => children.flat().filter((c) => c != null && c !== false);
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value != null) el.setAttribute(key, value);
  }
  el.append(...only(children));
  return el;
}
const ICONS = {
  copy: 'M6 6h8v8H6zM4 11H2V2h9v2',
  tick: 'm2.5 8.5 4 4 7-9',
  download: 'M8 2v8.5M4 7l4 4 4-4M2.5 14h11',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon ${name}`);
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
const button = (text, onclick, props = {}) => h('button', { type: 'button', class: 'button', onclick, ...props }, text);

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

const status = h('p', { class: 'sr', role: 'status' });
const view = h('div', { class: 'view' });
main.append(view, status);
function say(text) {
  status.textContent = '';
  requestAnimationFrame(() => { status.textContent = text; });
}

function show(...content) {
  edited = () => false;
  view.replaceChildren(...only(content));
}
function slideOpen() {
  if (reducedMotion.matches) return;
  view.animate({ clipPath: ['inset(0 0 100% 0)', 'inset(0 0 0 0)'], translate: ['0 -16px', '0 0'] },
    { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
}
function shake(el) {
  if (reducedMotion.matches) return;
  el.animate({ translate: ['0', '-9px', '8px', '-5px', '3px', '0'] }, { duration: 240 });
}

// Copying

function toText(fields, values) {
  return fields.filter(([key]) => values[key]).map(([key, label]) => `${label}: ${values[key]}`).join('\n');
}
function wholeTeam() {
  const fields = fieldsOf(team);
  const members = team.members.map((m, i) => `Member ${i + 1}\n${toText(fields.member, m)}`);
  return [toText(fields.team, team.team), ...members].filter(Boolean).join('\n\n');
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = h('textarea', { class: 'sr', readonly: true });
    box.value = text;
    main.append(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    return done;
  }
}

async function copy(el, text, what) {
  const focused = document.activeElement;
  const done = await writeClipboard(text);
  focused?.focus?.({ preventScroll: true });
  const note = el.querySelector('.note');
  clearTimeout(el.timer);
  note.textContent = done ? 'Copied' : 'Not copied';
  el.classList.toggle('copied', done);
  say(done ? `${what} copied` : `${what} could not be copied`);
  el.timer = setTimeout(() => {
    el.classList.remove('copied');
    note.textContent = '';
  }, 1400);
}

const copyIcons = () => h('span', { class: 'mark-copy' }, h('span', { class: 'note', 'aria-hidden': 'true' }), h('span', { class: 'spot' }, icon('copy'), icon('tick')));

function field(label, value) {
  const el = h('button', { type: 'button', class: 'field', 'aria-label': `Copy ${label}: ${value}`, onclick: () => copy(el, value, label) },
    h('span', { class: 'label' }, label), h('span', { class: 'value' }, value), copyIcons());
  return el;
}
function copyButton(text, getText, what) {
  const el = h('button', { type: 'button', class: 'button with-icon', onclick: () => copy(el, getText(), what) }, h('span', {}, text), copyIcons());
  return el;
}
const fieldGrid = (fields, values) =>
  h('div', { class: 'fields' }, fields.filter(([key]) => values[key]).map(([key, label]) => field(label, values[key])));

// Locked

function revealButton(input) {
  const el = h('button', { type: 'button', class: 'reveal', 'aria-pressed': 'false', 'aria-label': 'Show passphrase', onclick: () => setShown(input.type === 'password') }, 'Show');
  function setShown(shown) {
    input.type = shown ? 'text' : 'password';
    el.textContent = shown ? 'Hide' : 'Show';
    el.setAttribute('aria-pressed', String(shown));
  }
  return { el, setShown };
}

function passphraseField(label, props = {}) {
  const input = h('input', { id: props.id, type: 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const { el, setShown } = revealButton(input);
  return { el: h('div', { class: 'entry' }, h('label', { for: props.id }, label), h('div', { class: 'secret' }, input, el)), input, setShown };
}

function showLocked() {
  const input = h('input', { id: 'passphrase', type: 'password', placeholder: 'Passphrase', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const pass = { input, reveal: revealButton(input).el };
  const error = h('p', { class: 'error', id: 'unlock-error', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'button primary' }, 'Unlock');
  pass.input.setAttribute('aria-describedby', error.id);
  let busy = false;
  const box = h('form', {
    class: 'lock',
    onsubmit: async (e) => {
      e.preventDefault();
      if (busy || !pass.input.value) return pass.input.focus();
      busy = true;
      error.textContent = '';
      submit.textContent = 'Unlocking…';
      try {
        const candidate = await toSecret(pass.input.value);
        const data = await open(file, candidate, id);
        if (!box.isConnected) return;
        secret = candidate;
        team = data;
        pass.input.value = '';
        keyLoading = loadKey(candidate);
        showTeam();
        slideOpen();
        title.focus({ preventScroll: true });
        say('Unlocked');
      } catch (problem) {
        error.textContent = problem instanceof WrongPassphrase
          ? 'That passphrase does not open this team.'
          : 'The data file is damaged. Upload the last good copy again.';
        shake(box);
        pass.input.select();
      } finally {
        busy = false;
        submit.textContent = 'Unlock';
      }
    },
  }, h('label', { class: 'sr', for: 'passphrase' }, 'Passphrase'),
    h('div', { class: 'bar-field' }, pass.input, pass.reveal, submit), error);
  show(box);
  if (matchMedia('(hover: hover)').matches) pass.input.focus({ preventScroll: true });
}

function lock() {
  secret = null;
  team = null;
  key = null;
  if (file) showLocked();
  else start();
}

// One-click save. The key is stored in this browser, encrypted with the team's passphrase.

const KEY_STORE = `artifacts-key:${id}`;
const KEY_ID = `${id}/key`;
async function loadKey(from) {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY_STORE));
    const found = stored && (await open(stored, from, KEY_ID)).key;
    if (found && secret === from) key = found;
  } catch { /* sealed with an older passphrase, or no storage: the key has to be pasted again */ }
}
async function keepKey(value) {
  key = value;
  try {
    localStorage.setItem(KEY_STORE, JSON.stringify(await seal({ key: value }, secret, KEY_ID)));
  } catch { /* no storage: the key lasts until the page is locked */ }
}
function forgetKey() {
  key = null;
  try { localStorage.removeItem(KEY_STORE); } catch { /* there was nothing to remove */ }
}

// Unlocked

const driveLink = (cardId) => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(cardId)}`;

function memberCard(member, i) {
  const name = member.name || `Member ${i + 1}`;
  return h('section', { class: 'member' },
    h('div', { class: 'bar' },
      h('h2', { class: 'plain', 'data-scramble': true }, name),
      h('div', { class: 'actions' },
        member.idCard && h('a', { class: 'button with-icon', href: driveLink(member.idCard), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Download ID card of ${name}` }, 'Download ID card', icon('download')),
        copyButton('Copy member', () => toText(fieldsOf(team).member, member), name))),
    fieldGrid(fieldsOf(team).member, member));
}

function showTeam(notice) {
  show(
    h('div', { class: 'actions top' },
      copyButton('Copy whole team', wholeTeam, 'Whole team'),
      logoSrc && h('a', { class: 'button with-icon', href: logoSrc, download: logoName }, 'Download logo', icon('download')),
      button('Edit', () => showForm()),
      button('Lock', lock)),
    notice,
    oldLogo() && h('img', { class: 'logo private', src: oldLogo(), alt: 'Team logo' }),
    h('section', { class: 'member' }, fieldGrid(fieldsOf(team).team, team.team)),
    team.members.map(memberCard),
  );
}

// Editing

// Accepts a Drive file ID or any Drive link that contains one. Returns null if there is none.
function driveId(text) {
  const value = text.trim();
  if (!value) return '';
  const found = value.match(/\/d\/([\w-]{20,})/) ?? value.match(/[?&]id=([\w-]{20,})/) ?? value.match(/^([\w-]{20,})$/);
  return found ? found[1] : null;
}

let nextId = 0;
function entry(label, value = '', kind) {
  const inputId = `entry-${nextId++}`;
  const input = h('input', { id: inputId, type: 'text', inputmode: kind, autocomplete: 'off', spellcheck: 'false', autocapitalize: kind ? 'none' : null });
  input.value = value;
  return { el: h('div', { class: 'entry' }, h('label', { for: inputId }, label), input), input };
}
// The inputs for one team or member. sync() lays them out again after a field is added or removed,
// and keeps what was typed in a removed field in case the removal is undone.
function inputsFor(values, ...extra) {
  const made = new Map();
  const grid = h('div', { class: 'entries' });
  const get = ([key, label, kind]) => {
    if (!made.has(key)) made.set(key, entry(label, values[key], kind));
    return made.get(key);
  };
  return {
    grid,
    first: () => grid.querySelector('input'),
    sync: (fields) => grid.replaceChildren(...fields.map((f) => get(f).el), ...extra),
    read: (fields) => Object.fromEntries(fields.map((f) => [f[0], get(f).input.value.trim()]).filter(([, value]) => value)),
  };
}

// A list of field names that can be removed or added to. onchange gets the new list.
function fieldList(name, fields, defaults, onchange) {
  let current = [...fields];
  const chips = h('div', { class: 'names' });
  const problem = h('p', { class: 'error', role: 'alert' });
  const undo = h('p', { class: 'undo' });
  const adder = entry(`New ${name} field`);
  adder.input.maxLength = 40;
  adder.input.placeholder = name === 'team' ? 'e.g. Coach' : 'e.g. Blood group';

  function set(next) {
    current = next;
    chips.replaceChildren(...current.map((field) => h('span', { class: 'name' }, field[1],
      h('button', { type: 'button', 'aria-label': `Remove the ${field[1]} field`, onclick: () => remove(field) }, '×'))));
    onchange(current);
  }
  function remove(field) {
    const at = current.indexOf(field);
    set(current.filter((f) => f !== field));
    undo.replaceChildren(`${field[1]} removed${name === 'member' ? ' from every member' : ''}. `, button('Undo', () => {
      undo.replaceChildren();
      if (!current.some((f) => f[0] === field[0])) set(current.toSpliced(at, 0, field));
      adder.input.focus();
    }, { class: 'link' }));
    undo.querySelector('button').focus();
  }
  function add() {
    const label = adder.input.value.trim().replace(/\s+/g, ' ');
    const same = (f) => f[1].toLowerCase() === label.toLowerCase();
    problem.textContent = !label ? 'Type a name for the field.' : current.some(same) ? 'There is already a field with that name.' : '';
    if (!problem.textContent) {
      set([...current, defaults.find(same) ?? [`x${crypto.randomUUID().slice(0, 8)}`, label]]);
      undo.replaceChildren();
      adder.input.value = '';
      say(`${label} added`);
    }
    adder.input.focus();
  }
  adder.input.addEventListener('input', () => { problem.textContent = ''; });
  adder.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // adds the field instead of saving the form
    add();
  });
  set(current);
  return { el: h('div', { class: 'names-edit' }, h('h3', {}, name === 'team' ? 'Team fields' : 'Member fields'), chips, undo, h('div', { class: 'adder' }, adder.el, button('Add field', add)), problem), get: () => current };
}

// The logo is a public file of its own. Save sends it along with the encrypted data.
function logoPicker(onchange) {
  const old = oldLogo();
  const preview = h('img', { class: 'logo', src: old ?? logoSrc, alt: 'Team logo', hidden: !(old ?? logoSrc) });
  const problem = h('p', { class: 'error', role: 'alert' });
  const picker = { picked: null };
  async function prepare(file) {
    problem.textContent = '';
    try {
      picker.picked = await makeLogo(file);
      preview.src = picker.picked.preview;
      preview.hidden = false;
      onchange();
    } catch {
      problem.textContent = 'That file could not be read as an image. Use PNG, JPG, WebP or SVG.';
    }
  }
  const input = h('input', { type: 'file', id: 'logo-file', hidden: true, 'aria-label': 'Logo image', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', onchange: async () => {
    if (input.files.length) await prepare(input.files[0]);
    input.value = '';
  } });
  const toBlob = (dataUrl) => {
    const [type, data] = dataUrl.slice(5).split(';base64,');
    return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type });
  };
  picker.el = h('div', { class: 'pick' }, preview,
    h('div', { class: 'actions' }, old && button('Make this logo public', () => prepare(toBlob(old))),
      button(old || logoSrc ? 'Change logo' : 'Choose a logo', () => input.click())),
    input, problem);
  return picker;
}

const NEW_KEY = 'https://github.com/settings/personal-access-tokens/new?name=artifacts&description=One-click+save&target_name=rif-x43&expires_in=365&contents=write';
function keyPicker() {
  const typed = entry('Paste the key');
  typed.input.id = 'github-key';
  typed.input.type = 'password';
  typed.el.firstChild.htmlFor = 'github-key';
  const problem = h('p', { class: 'error', role: 'alert' });
  typed.input.addEventListener('input', () => { problem.textContent = ''; });
  const inside = h('div', { class: 'in' });
  const el = h('details', {}, h('summary', {}, 'One-click save'), inside);
  const steps = () => inside.replaceChildren(
    h('ol', {},
      h('li', {}, link(NEW_KEY, 'Create a key on GitHub'), '. Under “Repository access”, pick “Only select repositories” and choose ', h('b', {}, 'artifacts'), '.'),
      h('li', {}, 'Paste it here and save.')),
    typed.el, problem,
    h('p', { class: 'hint' }, 'The key stays in this browser, locked with your passphrase.'));
  keyLoading.then(() => {
    if (!key) return steps();
    inside.replaceChildren(h('p', {}, 'On in this browser.'), button('Turn off', () => {
      forgetKey();
      steps();
      typed.input.focus();
    }));
  });
  return {
    el,
    typed: () => typed.input.value.trim(),
    fail(message) {
      steps();
      el.open = true;
      problem.textContent = message;
      typed.input.focus();
    },
  };
}

function showForm() {
  const firstUse = !team;
  const initial = team ?? { team: {}, members: [{}] };
  const fields = fieldsOf(team);
  const teamPart = inputsFor(initial.team);
  const list = h('div', { class: 'members' });
  let members = [];
  let ready = false; // the form is still being put together until this is true
  const changedField = () => { if (ready) refresh(); };

  const teamNames = fieldList('team', fields.team, TEAM_FIELDS, (next) => { teamPart.sync(next); changedField(); });
  const memberNames = fieldList('member', fields.member, MEMBER_FIELDS, (next) => {
    members.forEach((m) => m.part.sync(next));
    changedField();
  });

  const renumber = () => members.forEach((m, i) => {
    m.heading.textContent = `Member ${i + 1}`;
    m.remove.setAttribute('aria-label', `Remove member ${i + 1}`);
  });
  function addMember(values = {}) {
    const card = entry('ID card: Google Drive link or file ID', values.idCard, 'url');
    const problem = h('p', { class: 'error', role: 'alert' });
    card.input.addEventListener('input', () => { problem.textContent = ''; });
    const part = inputsFor(values, h('div', { class: 'wide' }, card.el, problem));
    part.sync(memberNames.get());
    const member = { heading: h('h2'), remove: button('Remove', () => removeMember(member)), part, card, problem };
    member.read = () => {
      const idCard = driveId(card.input.value);
      return { ...part.read(memberNames.get()), ...(idCard === '' ? {} : { idCard: idCard ?? card.input.value }) };
    };
    member.el = h('section', { class: 'member' }, h('div', { class: 'bar' }, member.heading, member.remove), part.grid);
    members.push(member);
    list.append(member.el);
    renumber();
    return member;
  }
  function removeMember(member) {
    const at = members.indexOf(member);
    members = members.filter((m) => m !== member);
    const undo = h('p', { class: 'removed' }, `Member ${at + 1} removed. `, button('Undo', () => {
      members.splice(at, 0, member);
      member.part.sync(memberNames.get());
      undo.replaceWith(member.el);
      renumber();
      refresh();
      member.remove.focus();
    }, { class: 'link' }));
    member.el.replaceWith(undo);
    renumber();
    refresh();
    undo.querySelector('button').focus();
  }
  initial.members.forEach((m) => addMember(m));

  const pass = passphraseField(firstUse ? 'Passphrase' : 'New passphrase', { id: 'new-passphrase' });
  const again = passphraseField('Type it again', { id: 'new-passphrase-again' });
  const passProblem = h('p', { class: 'error', role: 'alert' });
  const suggestion = h('button', { type: 'button', class: 'link', onclick: () => {
    pass.input.value = again.input.value = suggestPassphrase();
    pass.setShown(true);
    again.setShown(true);
    passProblem.textContent = '';
    refresh();
    say('A passphrase has been filled in. Save it somewhere safe.');
  } }, 'Suggest one');
  const fold = (name, open, ...content) => h('details', { open }, h('summary', {}, name), h('div', { class: 'in' }, content));
  const passPart = fold(firstUse ? 'Set a passphrase' : 'Change the passphrase', firstUse,
    h('p', { class: 'hint' },
      `${firstUse ? '' : 'Leave this empty to keep the current one. '}At least ${MIN_PASSPHRASE} characters. Longer is safer, and it cannot be recovered. `, suggestion),
    h('div', { class: 'entries' }, pass.el, again.el), passProblem);
  const logo = logoPicker(() => refresh());
  const keys = LIVE ? keyPicker() : null;

  const read = () => ({
    team: teamPart.read(teamNames.get()),
    members: members.map((m) => m.read()).filter((m) => Object.keys(m).length),
    fields: { team: teamNames.get(), member: memberNames.get() },
    ...(oldLogo() ? { logo: oldLogo() } : {}),
  });
  const before = JSON.stringify(read());
  const changed = () => JSON.stringify(read()) !== before || Boolean(pass.input.value || again.input.value || logo.picked || keys?.typed());
  const note = h('p', { class: 'note', role: 'status' });
  const save = h('button', { type: 'submit', class: 'button primary' }, 'Save');
  const byHand = button('Save by hand', () => saveForm(true), { hidden: true });
  const refresh = () => { note.textContent = changed() ? 'Unsaved changes' : ''; };

  // Returns the passphrase and key that were typed, or null after pointing at a mistake.
  function check() {
    const badCard = members.find((m) => driveId(m.card.input.value) === null);
    if (badCard) {
      badCard.problem.textContent = 'Paste the file’s Google Drive link, or its file ID.';
      badCard.card.input.focus();
      return null;
    }
    const typed = pass.input.value;
    const wantsPass = Boolean(firstUse || typed || again.input.value);
    const wrong = !wantsPass ? '' : typed.length < MIN_PASSPHRASE ? `Use at least ${MIN_PASSPHRASE} characters.`
      : typed !== again.input.value ? 'The two passphrases are different.' : '';
    passProblem.textContent = wrong;
    if (wrong) {
      passPart.open = true;
      (typed.length < MIN_PASSPHRASE ? pass : again).input.focus();
      return null;
    }
    const newKey = keys?.typed() ?? '';
    if (newKey && !/^github_pat_\w+$/.test(newKey)) {
      keys.fail('Use a key that starts with “github_pat_”. Other kinds can reach all your repos.');
      return null;
    }
    return { newPass: wantsPass ? typed : null, newKey };
  }

  let busy = false;
  async function saveForm(manual) {
    if (busy) return;
    const input = check();
    if (!input) return;
    busy = true;
    save.textContent = 'Saving…';
    byHand.hidden = true;
    form.inert = true;
    try {
      await keyLoading;
      const useKey = manual ? '' : input.newKey || key;
      const data = read();
      if (useKey && logo.picked) delete data.logo; // the public one replaces it
      const nextSecret = input.newPass === null ? secret : await toSecret(input.newPass);
      const nextFile = await seal(data, nextSecret, id);
      // Prove the new file opens before anything old is replaced.
      if (JSON.stringify(await open(nextFile, nextSecret, id)) !== JSON.stringify(data)) throw new Error('check failed');
      if (!form.isConnected) return;
      const bytes = toBytes(nextFile);
      let notice;
      if (useKey) {
        const newLogo = logo.picked;
        if (newLogo) {
          await publishLogo(newLogo, useKey);
          logo.picked = null;
        }
        base = await upload(`${folder}/${fileName}`, bytes, base, useKey);
        file = nextFile;
        if (!form.isConnected) return;
        [secret, team] = [nextSecret, data];
        if (input.newKey || input.newPass !== null) await keepKey(useKey);
        if (!form.isConnected) return;
        notice = h('p', { class: 'saved' }, newLogo ? 'Saved. The new logo reaches the home page in a few minutes.' : 'Saved');
        say('Saved');
      } else {
        ours.add(await blobSha(bytes));
        [secret, file, team] = [nextSecret, nextFile, data];
        if (input.newPass !== null && key) await keepKey(key); // lock it with the new passphrase
        if (!form.isConnected) return;
        const files = [[new Blob([bytes], { type: 'application/json' }), fileName]];
        if (logo.picked) files.push([logo.picked.blob, logoName]);
        files.forEach((f) => saveFile(...f));
        notice = uploadSteps(files);
        say(`${files.map((f) => f[1]).join(' and ')} downloaded. Upload to GitHub to finish.`);
      }
      showTeam(notice);
      title.focus({ preventScroll: true });
      scrollTo({ top: 0 });
    } catch (problem) {
      const known = problem instanceof SaveProblem;
      note.textContent = problem.kind === 'key' ? 'Not saved' : known ? problem.message : 'Saving failed. Try again.';
      byHand.hidden = !known || problem.kind === 'newer'; // by hand would overwrite the newer version
      form.inert = false;
      if (problem.kind === 'key') keys.fail(problem.message);
    } finally {
      busy = false;
      form.inert = false;
      save.textContent = 'Save';
    }
  }

  const form = h('form', {
    class: 'edit',
    novalidate: true,
    oninput: refresh,
    onsubmit: (e) => {
      e.preventDefault();
      saveForm(false);
    },
  },
  firstUse && h('p', { class: 'hint first plain' }, 'There is no data here yet. Fill in what you need, set a passphrase, and save.'),
  h('section', { class: 'member' }, h('div', { class: 'bar' }, h('h2', {}, 'Team')), teamPart.grid),
  list,
  button('Add member', () => {
    addMember().part.first()?.focus();
    refresh();
  }, { class: 'button add' }),
  h('div', { class: 'folds' }, passPart,
    fold('Fields', false, teamNames.el, memberNames.el),
    fold('Logo', false, h('p', { class: 'hint' }, 'Anyone can see the logo.'), logo.el),
    keys?.el),
  h('div', { class: 'savebar' }, note, byHand,
    !firstUse && button('Cancel', () => { if (mayDiscard()) showTeam(); }),
    save));
  show(form);
  edited = changed;
  ready = true;
  if (!firstUse) teamPart.first()?.focus({ preventScroll: true });
}

const mayDiscard = () => !edited() || confirm('Discard your unsaved changes?');

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const toBytes = (sealed) => new TextEncoder().encode(`${JSON.stringify(sealed, null, 1)}\n`);

async function publishLogo({ blob, preview }, useKey) {
  const path = `${folder}/${logoName}`;
  let current;
  try {
    current = await newest(path, useKey);
  } catch { /* the upload below explains what is wrong */ }
  await upload(path, new Uint8Array(await blob.arrayBuffer()), current ? await blobSha(current) : null, useKey);
  logoSrc = preview;
  const shown = main.querySelector('.heading .logo') ?? h('img', { class: 'logo', alt: 'Team logo' });
  shown.src = preview;
  title.before(shown);
}

function uploadSteps(files) {
  const names = files.flatMap(([, name], i) => [i ? ' and ' : '', h('b', {}, name)]);
  const box = h('section', { class: 'steps' },
    h('h2', {}, 'One step left: upload to GitHub'),
    h('ol', {},
      h('li', {}, 'Find ', names, ' in your downloads. If your browser added something like “(1)”, rename it back.'),
      h('li', {}, 'Add it on ', link(uploadPage, 'the upload page'), ' and commit to main.')),
    LIVE && h('p', {}, 'To skip this next time, open Edit and set up One-click save.'),
    h('div', { class: 'actions' }, files.map((f) => button(files.length > 1 ? `Download ${f[1]}` : 'Download again', () => saveFile(...f))),
      button('Done', () => box.remove())));
  return box;
}

// Starting up

// GitHub has a saved file at once, while the site needs a few minutes. If GitHub does not answer, the site's copy is used.
async function loadFile() {
  if (LIVE) {
    try {
      const bytes = await newest(`${folder}/${fileName}`);
      if (bytes) return bytes;
    } catch { /* offline, slow or too many requests */ }
  }
  const response = await fetch(fileName, { cache: 'no-cache' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  return new Uint8Array(await response.arrayBuffer());
}

async function start() {
  show(h('p', { class: 'hint' }, 'Loading…'));
  try {
    const bytes = await loadFile();
    base = bytes && await blobSha(bytes);
    if (!bytes) return showForm();
    file = JSON.parse(new TextDecoder().decode(bytes));
    showLocked();
  } catch {
    show(h('p', { class: 'error', role: 'alert' }, 'The data file could not be loaded. Check your connection.'), button('Try again', start));
  }
}

addEventListener('beforeunload', (e) => { if (edited()) e.preventDefault(); });
// A page kept for the Back button must not come back unlocked.
addEventListener('pagehide', (e) => { if (e.persisted) lock(); });

title.tabIndex = -1;
// Imported artifacts share this web address, so a page that another page controls stays locked away.
if (window.top !== window || window.opener) {
  show(h('p', { class: 'hint' }, 'For safety, this page only works in a tab of its own. '), h('a', { class: 'button', href: location.href, target: '_blank', rel: 'noopener' }, 'Open it in a new tab'));
} else {
  start();
}
