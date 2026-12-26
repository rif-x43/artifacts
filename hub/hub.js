// Search, category filter and card movement on the home page.
import { reducedMotion } from '../shared/reveals.js';
import { startDots } from './dots.js';

startDots(document.querySelector('.dots'));

const form = document.querySelector('.find');
const input = document.querySelector('#search');
const chips = [...document.querySelectorAll('.chip')];
const cards = [...document.querySelectorAll('.card')];
const none = document.querySelector('.none');
const status = document.querySelector('[role=status]');
let category = '';

// Pages inside another artifact stay out of the main grid, but search finds them.
function matches(card, words) {
  if (category && card.dataset.category !== category) return false;
  if (!words.length) return !('nested' in card.dataset);
  return words.every((word) => card.dataset.search.includes(word));
}

function update() {
  const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
  const before = new Map(cards.filter((c) => !c.hidden).map((c) => [c, c.getBoundingClientRect()]));
  let shown = 0;
  for (const card of cards) {
    card.hidden = !matches(card, words);
    if (!card.hidden) shown++;
  }
  none.hidden = shown > 0;
  none.firstElementChild.textContent = `Nothing matches “${input.value.trim()}”${category ? ` in ${category}` : ''}.`;
  status.textContent = `${shown} ${shown === 1 ? 'artifact' : 'artifacts'} shown`;
  if (!reducedMotion.matches) glide(before);
}

function glide(before) {
  for (const card of cards) {
    if (card.hidden) continue;
    const from = before.get(card);
    const to = card.getBoundingClientRect();
    const options = { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' };
    if (!from) card.animate({ opacity: [0, 1] }, options);
    else if (from.left !== to.left || from.top !== to.top) {
      card.animate({ translate: [`${from.left - to.left}px ${from.top - to.top}px`, '0 0'] }, options);
    }
  }
}

function clear() {
  input.value = '';
  update();
}

input.addEventListener('input', update);
form.addEventListener('submit', (e) => e.preventDefault());
form.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  category = chip.dataset.filter;
  chips.forEach((c) => c.setAttribute('aria-pressed', c === chip));
  update();
});
none.querySelector('button').addEventListener('click', () => {
  clear();
  input.focus();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target === input) return clear();
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  input.focus();
  input.select();
});

// The logo already leads here, so it returns to the top instead of reloading.
document.querySelector('.brand').addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  scrollTo({ top: 0 });
});

// The browser may restore typed text after going back.
if (input.value) update();
addEventListener('pageshow', () => { if (input.value) update(); });
