// Theme choice, logo and dots. Used by every page that has the site header.
import { hangCord } from './cord.js';
import { startDots } from './dots.js';
import { reveal } from './reveals.js';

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
  document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  label();
  document.dispatchEvent(new Event('themechange'));
}

function toggle(x, y) {
  const next = wanted === 'dark' ? 'light' : 'dark';
  wanted = next;
  store.set(next);
  reveal(() => { if (wanted === next) apply(next); }, x, y);
}

systemDark.addEventListener('change', (e) => {
  if (!store.get()) apply(e.matches ? 'dark' : 'light');
});
// Keep other open tabs in step.
addEventListener('storage', (e) => {
  if (e.key === KEY && (e.newValue === 'dark' || e.newValue === 'light')) apply(e.newValue);
});

hangCord(cord, toggle);
startDots(document.querySelector('.dots'));

// The header scrolls away with the page, and a slim one slides back in on the way up.
const header = document.querySelector('.site-header');
const PINS = 80; // the full header's height, so it is out of sight before the slim one takes over
const LANDS = 12; // here the logo is at the same height in both, so the change does not show
let turned = Math.max(0, scrollY); // where the scroll last changed direction or moved on

function follow() {
  const y = Math.max(0, Math.min(scrollY, root.scrollHeight - innerHeight));
  const { classList } = header;
  if (y <= LANDS) classList.remove('pinned', 'away', 'glide');
  else if (!classList.contains('pinned')) {
    if (y > PINS) classList.add('pinned', 'away');
  } else if (Math.abs(y - turned) > 6) {
    const away = y > turned && !header.matches(':has(:focus-visible)');
    if (away !== classList.contains('away')) classList.add('glide');
    classList.toggle('away', away);
  }
  if (Math.abs(y - turned) > 6 || y <= LANDS) turned = y;
}
addEventListener('scroll', follow, { passive: true });
follow();

const brand = document.querySelector('.brand');
// Each jiggle leans a different way and by a different amount.
brand.addEventListener('pointerenter', () => {
  brand.style.setProperty('--lean', (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.7));
});
brand.addEventListener('pointerdown', () => brand.classList.add('jiggle'));
brand.addEventListener('animationend', (e) => {
  if (e.target.matches('.y')) brand.classList.remove('jiggle'); // the yellow block finishes last
});

label();
