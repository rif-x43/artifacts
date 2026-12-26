// A team page: unlock, copy, edit and save. Decrypted data lives only in this module's variables
// and the page itself, and lock() clears both.
import { reducedMotion } from './reveals.js';
import { MIN_PASSPHRASE, open, seal, suggestPassphrase, toSecret, WrongPassphrase } from './vault.js';

const REPO = 'https://github.com/rif-x43/artifacts';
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

const main = document.querySelector('#team');
const title = main.querySelector('h1');
const id = main.dataset.id;
const fileName = `${id.split('/').pop()}.enc.json`;
const folder = `artifacts/${id}/source`;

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
const button = (text, onclick, props = {}) => h('button', { type: 'button', class: 'button', onclick, ...props }, text);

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
  const members = team.members.map((m, i) => `Member ${i + 1}\n${toText(MEMBER_FIELDS, m)}`);
  return [toText(TEAM_FIELDS, team.team), ...members].filter(Boolean).join('\n\n');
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

const copyIcons = () => h('span', { class: 'mark-copy' }, h('span', { class: 'note', 'aria-hidden': 'true' }), icon('copy'), icon('tick'));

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
  const pass = passphraseField('Passphrase', { id: 'passphrase' });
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
  }, pass.el, submit, error);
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
      h('h2', { 'data-scramble': true }, name),
      h('div', { class: 'actions' },
        member.idCard && h('a', { class: 'button with-icon', href: driveLink(member.idCard), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Download ID card of ${name}` }, 'Download ID card', icon('download')),
        copyButton('Copy member', () => toText(MEMBER_FIELDS, member), name))),
    fieldGrid(MEMBER_FIELDS, member));
}

function showTeam(notice) {
  show(
    h('div', { class: 'actions top' },
      copyButton('Copy whole team', wholeTeam, 'Whole team'),
      button('Edit', () => showForm()),
      button('Lock', lock)),
    notice,
    h('section', { class: 'member' }, fieldGrid(TEAM_FIELDS, team.team)),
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
function entries(fields, values) {
  const made = fields.map(([key, label, kind]) => [key, entry(label, values[key], kind)]);
  return {
    els: made.map(([, e]) => e.el),
    first: made[0][1].input,
    read: () => Object.fromEntries(made.map(([key, e]) => [key, e.input.value.trim()]).filter(([, value]) => value)),
  };
}

function showForm() {
  const firstUse = !team;
  const initial = team ?? { team: {}, members: [{}] };
  const teamPart = entries(TEAM_FIELDS, initial.team);
  const list = h('div', { class: 'members' });
  let members = [];

  const renumber = () => members.forEach((m, i) => {
    m.heading.textContent = `Member ${i + 1}`;
    m.remove.setAttribute('aria-label', `Remove member ${i + 1}`);
  });
  function addMember(values = {}) {
    const part = entries(MEMBER_FIELDS, values);
    const card = entry('ID card: Google Drive link or file ID', values.idCard, 'url');
    const problem = h('p', { class: 'error', role: 'alert' });
    card.input.addEventListener('input', () => { problem.textContent = ''; });
    const member = { heading: h('h2'), remove: button('Remove', () => removeMember(member)), first: part.first, card, problem };
    member.read = () => {
      const idCard = driveId(card.input.value);
      return { ...part.read(), ...(idCard === '' ? {} : { idCard: idCard ?? card.input.value }) };
    };
    member.el = h('section', { class: 'member' }, h('div', { class: 'bar' }, member.heading, member.remove),
      h('div', { class: 'entries' }, part.els, h('div', { class: 'wide' }, card.el, problem)));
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

  const read = () => ({ team: teamPart.read(), members: members.map((m) => m.read()).filter((m) => Object.keys(m).length) });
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
  firstUse && h('p', { class: 'hint first' }, 'There is no data here yet. Fill in what you need, set a passphrase, and save. If you uploaded a file in the last few minutes, wait for it to appear and refresh instead.'),
  h('section', { class: 'member' }, h('div', { class: 'bar' }, h('h2', {}, 'Team')), h('div', { class: 'entries' }, teamPart.els)),
  list,
  button('Add member', () => {
    addMember().first.focus();
    refresh();
  }, { class: 'button add' }),
  passPart,
  h('div', { class: 'savebar' }, note,
    !firstUse && button('Cancel', () => { if (mayDiscard()) showTeam(); }),
    save));
  show(form);
  edited = changed;
  if (!firstUse) teamPart.first.focus({ preventScroll: true });
}

const mayDiscard = () => !edited() || confirm('Discard your unsaved changes?');

function download() {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(file, null, 1)}\n`], { type: 'application/json' }));
  h('a', { href: url, download: fileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function uploadSteps() {
  const box = h('section', { class: 'steps' },
    h('h2', {}, 'One step left: upload the file'),
    h('ol', {},
      h('li', {}, 'Find ', h('b', {}, fileName), ' in your downloads. If your browser added something like “(1)”, rename it back to exactly this.'),
      h('li', {}, 'Open ', h('a', { href: `${REPO}/upload/main/${folder}`, target: '_blank', rel: 'noopener noreferrer' }, 'the upload page on GitHub'), '. It puts the file in ', h('b', {}, folder), '.'),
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
