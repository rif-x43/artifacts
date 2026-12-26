// A team page: unlock, copy, edit and save. Decrypted data lives only in this module's variables
// and the page itself, and lock() clears both.
import { aimFlood } from './hover.js';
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
const hasLogo = Boolean(main.querySelector('.logo'));
// Logos were first saved inside the encrypted data. One found there is kept until a public one replaces it.
const oldLogo = () => (!hasLogo && /^data:image\/(png|jpeg|webp);base64,[\w+/]+=*$/.test(team?.logo) ? team.logo : null);
const metaLink = `${REPO}/edit/main/artifacts/${id}/meta.json`;

let file = null; // the encrypted file, as downloaded
let secret = null; // a key object made from the passphrase, not the passphrase itself
let team = null; // decrypted data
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
function padlock() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 48 60');
  svg.setAttribute('class', 'padlock');
  svg.setAttribute('aria-hidden', 'true');
  for (const [name, d] of [['shackle', 'M12 32V17a12 12 0 0 1 24 0v15'], ['body', 'M7 27h34a3 3 0 0 1 3 3v24a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V30a3 3 0 0 1 3-3z'], ['hole', 'M24 36a4 4 0 0 1 2 7.5V49h-4v-5.500a4 4 0 0 1 2-7.500z']]) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('class', name);
    path.setAttribute('d', d);
    svg.append(path);
  }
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

async function copy(el, text, what, event) {
  const focused = document.activeElement;
  const done = await writeClipboard(text);
  focused?.focus?.({ preventScroll: true });
  const note = el.querySelector('.note');
  clearTimeout(el.timer);
  note.textContent = done ? 'Copied' : 'Not copied';
  if (done) {
    // The flood starts where the field was tapped, or in the middle for the keyboard.
    const box = el.getBoundingClientRect();
    const tapped = event?.detail > 0;
    aimFlood(el, tapped ? event.clientX : box.left + box.width / 2, tapped ? event.clientY : box.top + box.height / 2, 'pointer');
  }
  el.classList.toggle('copied', done);
  say(done ? `${what} copied` : `${what} could not be copied`);
  el.timer = setTimeout(() => {
    el.classList.remove('copied');
    note.textContent = '';
  }, 1400);
}

const copyIcons = () => h('span', { class: 'mark-copy' }, h('span', { class: 'note', 'aria-hidden': 'true' }), h('span', { class: 'spot' }, icon('copy'), icon('tick')));

function field(label, value) {
  const el = h('button', { type: 'button', class: 'field', 'aria-label': `Copy ${label}: ${value}`, onclick: (e) => copy(el, value, label, e) },
    h('span', { class: 'label' }, label), h('span', { class: 'value' }, value), copyIcons());
  return el;
}
function copyButton(text, getText, what) {
  const el = h('button', { type: 'button', class: 'button with-icon', onclick: (e) => copy(el, getText(), what, e) }, h('span', {}, text), copyIcons());
  return el;
}
const fieldGrid = (fields, values) =>
  h('div', { class: 'fields' }, fields.filter(([key]) => values[key]).map(([key, label]) => field(label, values[key])));

// Locked

function passphraseField(label, props = {}) {
  const input = h('input', { id: props.id, type: 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', oninput: props.oninput });
  const reveal = h('button', { type: 'button', class: 'reveal', 'aria-pressed': 'false', 'aria-label': 'Show passphrase', onclick: () => setShown(input.type === 'password') }, 'Show');
  function setShown(shown) {
    input.type = shown ? 'text' : 'password';
    reveal.textContent = shown ? 'Hide' : 'Show';
    reveal.setAttribute('aria-pressed', String(shown));
  }
  return { el: h('div', { class: 'entry' }, h('label', { for: props.id }, label), h('div', { class: 'secret' }, input, reveal)), input, setShown };
}

function showLocked() {
  const lockIcon = padlock();
  // Every key pressed nudges the padlock a random way.
  const nudge = () => {
    if (reducedMotion.matches) return;
    const turn = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 6);
    lockIcon.animate({ rotate: ['0deg', `${turn}deg`, `${-turn / 3}deg`, '0deg'] }, { duration: 220, easing: 'ease-out' });
  };
  const pass = passphraseField('Passphrase', { id: 'passphrase', oninput: nudge });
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
        lockIcon.classList.add('open');
        if (!reducedMotion.matches) await new Promise((done) => { setTimeout(done, 240); });
        if (!box.isConnected || !team) return;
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
  }, h('div', { class: 'tile' }, lockIcon), h('div', { class: 'keys' }, pass.el, submit, error));
  show(box);
  if (matchMedia('(hover: hover)').matches) pass.input.focus({ preventScroll: true });
}

function lock() {
  secret = null;
  team = null;
  if (file) showLocked();
  else start();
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
      hasLogo && h('a', { class: 'button with-icon', href: logoName, download: logoName }, 'Download logo', icon('download')),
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
  return { el: h('div', { class: 'names-edit' }, chips, undo, h('div', { class: 'adder' }, adder.el, button('Add field', add)), problem), get: () => current };
}

// The logo is a public file of its own, so it is uploaded separately from the encrypted data.
function logoPicker() {
  const old = oldLogo();
  const preview = h('div', { class: 'logo' }, (hasLogo || old) && h('img', { src: old ?? logoName, alt: 'Team logo' }));
  const next = h('p', { class: 'next', role: 'status' });
  const problem = h('p', { class: 'error', role: 'alert' });
  async function prepare(picked) {
    problem.textContent = '';
    try {
      const logo = await makeLogo(picked);
      preview.replaceChildren(h('img', { src: logo.preview, alt: 'New team logo' }));
      saveFile(logo.blob, logoName);
      next.replaceChildren('Downloaded ', h('b', {}, logoName), '. Add it on ', link(uploadPage, 'the upload page'), ' and choose “Create a new branch” when you commit.');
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
  return h('div', { class: 'pick' }, preview,
    h('div', { class: 'actions' }, old && button('Make this logo public', () => prepare(toBlob(old))),
      button(hasLogo || old ? 'Change logo' : 'Choose a logo', () => input.click())),
    hasLogo && link(`${REPO}/delete/main/${folder}/${logoName}`, 'Remove it on GitHub'),
    input, next, problem);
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
  const passPart = h('section', { class: 'member' },
    h('div', { class: 'bar' }, h('h2', {}, firstUse ? 'Set a passphrase' : 'Change the passphrase')),
    h('p', { class: 'hint' },
      `${firstUse ? '' : 'Leave this empty to keep the current one. '}At least ${MIN_PASSPHRASE} characters, but longer is much safer, because anyone can download the encrypted file and guess. It cannot be recovered if you forget it. `, suggestion),
    h('div', { class: 'entries' }, pass.el, again.el), passProblem);

  const read = () => ({
    team: teamPart.read(teamNames.get()),
    members: members.map((m) => m.read()).filter((m) => Object.keys(m).length),
    fields: { team: teamNames.get(), member: memberNames.get() },
    ...(oldLogo() ? { logo: oldLogo() } : {}),
  });
  const before = JSON.stringify(read());
  const changed = () => JSON.stringify(read()) !== before || Boolean(pass.input.value || again.input.value);
  const note = h('p', { class: 'note', role: 'status' });
  const save = h('button', { type: 'submit', class: 'button primary' }, 'Save');
  const refresh = () => { note.textContent = changed() ? 'Unsaved changes' : ''; };

  let busy = false;
  const form = h('form', {
    class: 'edit',
    novalidate: true,
    oninput: refresh,
    onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      const badCard = members.find((m) => driveId(m.card.input.value) === null);
      if (badCard) {
        badCard.problem.textContent = 'Paste the file’s Google Drive link, or its file ID.';
        return badCard.card.input.focus();
      }
      const typed = pass.input.value;
      const wantsPass = firstUse || typed || again.input.value;
      if (wantsPass && typed.length < MIN_PASSPHRASE) {
        passProblem.textContent = `Use at least ${MIN_PASSPHRASE} characters.`;
        return pass.input.focus();
      }
      if (wantsPass && typed !== again.input.value) {
        passProblem.textContent = 'The two passphrases are different.';
        return again.input.focus();
      }
      busy = true;
      save.textContent = 'Encrypting…';
      form.inert = true;
      try {
        const data = read();
        const nextSecret = wantsPass ? await toSecret(typed) : secret;
        const nextFile = await seal(data, nextSecret, id);
        // Prove the new file opens before anything old is replaced.
        if (JSON.stringify(await open(nextFile, nextSecret, id)) !== JSON.stringify(data)) throw new Error('check failed');
        if (!form.isConnected) return;
        [secret, file, team] = [nextSecret, nextFile, data];
        download();
        showTeam(uploadSteps());
        title.focus({ preventScroll: true });
        scrollTo({ top: 0 });
        say(`${fileName} downloaded. Upload it to GitHub to finish.`);
      } catch {
        note.textContent = 'Saving failed. Nothing was changed. Try again.';
      } finally {
        busy = false;
        form.inert = false;
        save.textContent = 'Save';
      }
    },
  },
  firstUse && h('p', { class: 'hint first plain' }, 'There is no data here yet. Fill in what you need, set a passphrase, and save. If you uploaded a file in the last few minutes, wait for it to appear and refresh instead.'),
  h('section', { class: 'member' }, h('div', { class: 'bar' }, h('h2', {}, 'Team')), teamPart.grid, teamNames.el),
  h('section', { class: 'member' }, h('div', { class: 'bar' }, h('h2', {}, 'Member fields')),
    h('p', { class: 'hint' }, 'Adding or removing a field here changes every member.'), memberNames.el),
  list,
  button('Add member', () => {
    addMember().part.first()?.focus();
    refresh();
  }, { class: 'button add' }),
  passPart,
  h('section', { class: 'member' }, h('div', { class: 'bar' }, h('h2', {}, 'Public details')),
    h('p', { class: 'hint' }, 'Anyone can see the logo, title, description and date, so they are kept apart from this form. Save does not change them.'),
    logoPicker(),
    h('p', {}, link(metaLink, 'Edit the title, description and date on GitHub'))),
  h('div', { class: 'savebar' }, note,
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
const download = () => saveFile(new Blob([`${JSON.stringify(file, null, 1)}\n`], { type: 'application/json' }), fileName);

function uploadSteps() {
  const box = h('section', { class: 'steps' },
    h('h2', {}, 'One step left: upload the file'),
    h('ol', {},
      h('li', {}, 'Find ', h('b', {}, fileName), ' in your downloads. If your browser added something like “(1)”, rename it back to exactly this.'),
      h('li', {}, 'Open ', link(uploadPage, 'the upload page on GitHub'), '. It puts the file in ', h('b', {}, folder), '.'),
      h('li', {}, 'Add the file, keep “Commit directly to the main branch” selected, and commit. The site updates itself in a few minutes. Until then, refreshing shows the old version, so don’t edit from it.')),
    h('div', { class: 'actions' }, button('Download again', download), button('Done', () => box.remove())));
  return box;
}

// Starting up

async function start() {
  show(h('p', { class: 'hint' }, 'Loading…'));
  try {
    const response = await fetch(fileName, { cache: 'no-cache' });
    if (response.status === 404) return showForm();
    if (!response.ok) throw new Error(String(response.status));
    file = await response.json();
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
