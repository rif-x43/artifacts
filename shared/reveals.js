// Theme reveals. reveal(change, x, y) runs change() at once and animates the result from the cord at x, y.
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const root = document.documentElement;
const effects = { circle, ink, decrypt };
let current = null;

const memory = (storage, key) => ({
  get() { try { return storage().getItem(key) ?? ''; } catch { return ''; } },
  set(value) { try { storage().setItem(key, value); } catch { /* not remembered */ } },
});
const last = memory(() => sessionStorage, 'artifacts-last-reveal');
const slow = memory(() => localStorage, 'artifacts-slow-reveals');

function pick() {
  const tooSlow = slow.get().split(' ');
  const choices = Object.keys(effects).filter((name) => name !== last.get() && !tooSlow.includes(name));
  return choices[Math.floor(Math.random() * choices.length)] ?? 'circle';
}

export function reveal(change, x, y) {
  current?.skipTransition();
  if (reducedMotion.matches || !document.startViewTransition) return change();
  const name = pick();
  last.set(name);
  root.dataset.reveal = name;
  const transition = effects[name](change, x, y);
  current = transition;
  transition.ready.then(() => watchSpeed(name, transition), () => {});
  transition.finished.finally(() => {
    if (current !== transition) return;
    current = null;
    delete root.dataset.reveal;
  });
}

// On a phone that cannot keep up with an effect, later pulls stop choosing it.
function watchSpeed(name, transition) {
  if (name === 'circle' || !matchMedia('(pointer: coarse)').matches) return;
  const begin = performance.now();
  let frames = 0;
  let running = true;
  const count = () => { if (running) { frames++; requestAnimationFrame(count); } };
  requestAnimationFrame(count);
  transition.finished.finally(() => {
    running = false;
    const time = performance.now() - begin;
    if (time > 300 && frames / time < 0.03) slow.set(`${slow.get()} ${name}`.trim());
  });
}

const farthestCorner = (x, y) => Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

function animateLayer(transition, layer, frames, options) {
  transition.ready.then(
    () => root.animate(frames, { fill: 'both', ...options, pseudoElement: `::view-transition-${layer}(root)` }),
    () => {}, // skipped by a second pull: the theme has still changed
  );
}

function circle(change, x, y) {
  const transition = document.startViewTransition(change);
  const end = farthestCorner(x, y);
  animateLayer(transition, 'new', { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
    { duration: 550, easing: 'cubic-bezier(.45,0,.25,1)' });
  return transition;
}

const INK_SOLID = 0.31; // share of the ink picture's width that is solid in every direction
let nextInk = null;

// Draws a blot with a different soft, uneven edge each time.
function drawInk() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const waves = [3, 5, 8, 13, 21].map((n, i) => [n, 0.03 / (1 + i * 0.45), Math.random() * 6.283]);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5) / size - 0.5;
      const dy = (py + 0.5) / size - 0.5;
      const angle = Math.atan2(dy, dx);
      let edge = 0.41;
      for (const [n, height, phase] of waves) edge += height * Math.sin(n * angle + phase);
      const alpha = (edge - Math.hypot(dx, dy)) / 0.018 + 0.5;
      image.data[(py * size + px) * 4 + 3] = 255 * Math.min(1, Math.max(0, alpha));
    }
  }
  ctx.putImageData(image, 0, 0);
  const picture = new Image();
  picture.src = canvas.toDataURL();
  picture.decode().catch(() => {});
  return picture;
}
const prepareInk = () => { nextInk ??= drawInk(); };
if (!reducedMotion.matches && document.startViewTransition) (window.requestIdleCallback ?? setTimeout)(prepareInk);

function ink(change, x, y) {
  prepareInk();
  root.style.setProperty('--ink-shape', `url(${nextInk.src})`);
  nextInk = null;
  const transition = document.startViewTransition(change);
  const size = farthestCorner(x, y) / INK_SOLID;
  animateLayer(transition, 'new', {
    maskSize: ['0px 0px', `${size}px ${size}px`],
    maskPosition: [`${x}px ${y}px`, `${x - size / 2}px ${y - size / 2}px`],
  }, { duration: 680, easing: 'cubic-bezier(.4,0,.5,1)' });
  transition.finished.finally(prepareInk);
  return transition;
}

const GLYPHS = [...'abcdefghijklmnopqrstuvwxyz0123456789#%&=+/!:'];
let glyphWidths = null;

// Stand-ins about as wide as the real letter, so scrambled letters do not run into each other.
function standIns(letter, cache) {
  if (cache.has(letter)) return cache.get(letter);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = '800 100px Archivo, system-ui, sans-serif';
  const width = (glyph) => ctx.measureText(glyph).width;
  glyphWidths ??= GLYPHS.map((glyph) => [glyph, width(glyph)]);
  const real = width(letter);
  const byFit = [...glyphWidths].sort((a, b) => Math.abs(a[1] - real) - Math.abs(b[1] - real));
  const list = byFit.slice(0, 7).map(([glyph]) => glyph);
  cache.set(letter, list);
  return list;
}

let endScramble = () => {};

function decrypt(change) {
  const transition = document.startViewTransition(() => {
    change();
    scramble(600);
  });
  animateLayer(transition, 'old', { opacity: [1, 0] }, { duration: 120, easing: 'ease-out' });
  // Keeps the transition open until the last letter has settled.
  animateLayer(transition, 'new', { opacity: [1, 1] }, { duration: 600 });
  transition.finished.finally(() => endScramble());
  return transition;
}

// Real titles stay in place, transparent and readable by screen readers. The scrambled letters are
// a separate hidden layer, each fixed over the letter it stands for, so nothing on the page moves.
function scramble(duration) {
  endScramble();
  const layer = document.createElement('div');
  layer.className = 'scramble-layer';
  layer.setAttribute('aria-hidden', 'true');
  const titles = [...document.querySelectorAll('[data-scramble]')].filter((el) => {
    const box = el.getBoundingClientRect();
    return box.width && box.bottom > 0 && box.top < innerHeight;
  });
  const letters = [];
  const cache = new Map();
  const range = document.createRange();
  for (const title of titles) {
    const style = getComputedStyle(title);
    const text = title.firstChild;
    const value = text?.data ?? '';
    for (let i = 0; i < value.length; i++) {
      if (/\s/.test(value[i])) continue;
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const box = range.getBoundingClientRect();
      const span = document.createElement('span');
      Object.assign(span.style, {
        left: `${box.left + scrollX}px`, top: `${box.top + scrollY}px`, width: `${box.width}px`,
        lineHeight: `${box.height}px`, fontSize: style.fontSize, fontWeight: style.fontWeight, fontStretch: style.fontStretch,
      });
      letters.push({ span, real: value[i], glyphs: standIns(value[i], cache), settle: 120 + (duration - 200) * (i / value.length) });
      layer.append(span);
    }
  }
  const begin = performance.now();
  let frame = 0;
  let drawn = -Infinity;
  const draw = (now) => {
    const time = now - begin;
    if (now - drawn > 45) {
      drawn = now;
      for (const letter of letters) {
        if (letter.done) continue;
        letter.done = time >= letter.settle;
        letter.span.textContent = letter.done ? letter.real : letter.glyphs[Math.floor(Math.random() * letter.glyphs.length)];
      }
    }
    if (time < duration) frame = requestAnimationFrame(draw);
    else endScramble();
  };
  endScramble = () => {
    cancelAnimationFrame(frame);
    layer.remove();
    titles.forEach((title) => title.classList.remove('scrambling'));
    endScramble = () => {};
  };
  draw(begin);
  document.body.append(layer);
  titles.forEach((title) => title.classList.add('scrambling'));
}
