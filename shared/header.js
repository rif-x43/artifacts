// Theme choice, lamp cord and logo. Used by every page that has the site header.
import { reveal, reducedMotion } from './reveals.js';

const KEY = 'artifacts-theme';
const root = document.documentElement;
const cord = document.querySelector('.cord');
const systemDark = matchMedia('(prefers-color-scheme: dark)');

const store = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(value) { try { localStorage.setItem(KEY, value); } catch { /* the choice lasts for this visit only */ } },
};

function label() {
  cord.setAttribute('aria-label', root.dataset.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

// The theme last asked for. A reveal applies it a frame later, so the page can lag behind quick pulls.
let wanted = root.dataset.theme;

function apply(theme) {
  wanted = theme;
  root.dataset.theme = theme;
  label();
  document.dispatchEvent(new Event('themechange'));
}

function toggle() {
  const next = wanted === 'dark' ? 'light' : 'dark';
  wanted = next;
  store.set(next);
  const box = cord.getBoundingClientRect();
  reveal(() => { if (wanted === next) apply(next); }, box.left + box.width / 2, box.bottom - 12);
}

systemDark.addEventListener('change', (e) => {
  if (!store.get()) apply(e.matches ? 'dark' : 'light');
});
// Keep other open tabs in step.
addEventListener('storage', (e) => {
  if (e.key === KEY && (e.newValue === 'dark' || e.newValue === 'light')) apply(e.newValue);
});

const MAX_PULL = 28;
const DRAG = 5;
const rope = cord.querySelector('svg');
let start = null;
let pull = 0;
let dragged = false;

function spring(from) {
  rope.style.translate = '';
  if (reducedMotion.matches) return;
  const keys = [from, from ? -from * 0.4 : MAX_PULL * 0.7, from ? from * 0.18 : -8, from ? 0 : 3, 0];
  rope.animate(keys.map((y) => ({ translate: `0 ${y}px` })), { duration: 450, easing: 'ease-out' });
}

cord.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  start = e.clientY;
  pull = 0;
  dragged = false;
  cord.setPointerCapture(e.pointerId);
});
cord.addEventListener('pointermove', (e) => {
  if (start === null) return;
  const distance = Math.max(0, e.clientY - start);
  if (distance > DRAG) dragged = true;
  pull = MAX_PULL * (1 - Math.exp(-distance / MAX_PULL));
  if (!reducedMotion.matches) rope.style.translate = `0 ${pull}px`;
});
cord.addEventListener('pointerup', () => {
  if (start === null) return;
  start = null;
  if (!dragged) return; // a tap or click arrives as a click event below
  spring(pull);
  toggle();
  setTimeout(() => { dragged = false; }, 60);
});
cord.addEventListener('pointercancel', () => {
  if (start !== null) spring(pull);
  start = null;
  dragged = false;
});
cord.addEventListener('click', () => {
  if (dragged) { dragged = false; return; } // the drag has already switched the theme
  spring(0);
  toggle();
});

const brand = document.querySelector('.brand');
brand.addEventListener('pointerdown', () => brand.classList.add('hop'));
brand.addEventListener('animationend', () => brand.classList.remove('hop'));

label();
