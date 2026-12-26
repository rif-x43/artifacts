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
const slow = memory(() => localStorage, 'artifacts-poor-reveals');

function pick() {
  const tooSlow = slow.get().split(' ');
  const choices = Object.keys(effects).filter((name) => name !== last.get() && !tooSlow.includes(name));
  return oneOf(choices) ?? 'circle';
}

export function reveal(change, x, y) {
  current?.skipTransition();
  if (reducedMotion.matches || !document.startViewTransition) return change();
  const name = pick();
  last.set(name);
  root.dataset.reveal = name;
  delete root.dataset.turned;
  const transition = effects[name](change, x, y);
  current = transition;
  transition.ready.then(() => watchSpeed(name, transition), () => {});
  transition.finished.finally(() => {
    if (current !== transition) return;
    current = null;
    delete root.dataset.reveal;
    delete root.dataset.turned;
  });
}

// An effect that runs below 20 frames a second twice in a row on a phone is not chosen again there.
const poorRuns = {};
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
    if (time <= 300) return; // cut short by another pull
    poorRuns[name] = frames / time < 0.02 ? (poorRuns[name] ?? 0) + 1 : 0;
    if (poorRuns[name] === 2) slow.set(`${slow.get()} ${name}`.trim());
  });
}

const farthestCorner = (x, y) => Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

function animateLayer(transition, layer, frames, options) {
  transition.ready.then(
    () => root.animate(frames, { fill: 'both', ...options, pseudoElement: `::view-transition-${layer}` }),
    () => {}, // skipped by a second pull: the theme has still changed
  );
}

const between = (low, high) => low + Math.random() * (high - low);
const oneOf = (list) => list[Math.floor(Math.random() * list.length)];

// A yellow ring runs ahead of the new theme. The ring's width and pace differ each time.
// The new page is captured under its own name, "next", so it can sit on a yellow disc above the old page.
function circle(change, x, y) {
  const transition = document.startViewTransition(() => {
    if (current === transition) root.dataset.turned = '';
    change();
  });
  const ring = between(14, 46);
  const end = farthestCorner(x, y) + ring;
  const disc = (r) => `circle(${r}px at ${x}px ${y}px)`;
  const timing = {
    duration: between(620, 700),
    easing: oneOf(['cubic-bezier(.35,.1,.6,.9)', 'cubic-bezier(.5,.1,.5,.9)', 'cubic-bezier(.25,.2,.45,.95)']),
  };
  animateLayer(transition, 'group(next)', { clipPath: [disc(0), disc(end)] }, timing);
  animateLayer(transition, 'new(next)', [
    { clipPath: disc(0), offset: 0 },
    { clipPath: disc(0), offset: ring / end },
    { clipPath: disc(end - ring), offset: 1 },
  ], timing);
  return transition;
}

const INK_SOLID = 0.31; // share of the ink picture's width that is solid in every direction
let nextInk = null;

// Draws a blot with a different soft, uneven edge and a few loose drops each time.
function drawInk() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const waves = [[2, 4], [5, 7], [8, 12], [13, 19], [20, 30]].map(([low, high], i) => [
    Math.round(between(low, high)), 0.03 / (1 + i * 0.45), between(0, 6.283)]);
  const drops = Array.from({ length: Math.round(between(4, 9)) }, () => {
    const angle = between(0, 6.283);
    const far = between(0.43, 0.47);
    return [far * Math.cos(angle), far * Math.sin(angle), between(0.006, 0.022)];
  });
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5) / size - 0.5;
      const dy = (py + 0.5) / size - 0.5;
      const angle = Math.atan2(dy, dx);
      let edge = 0.41;
      for (const [n, height, phase] of waves) edge += height * Math.sin(n * angle + phase);
      let inside = edge - Math.hypot(dx, dy);
      for (const [x, y, radius] of drops) inside = Math.max(inside, radius - Math.hypot(dx - x, dy - y));
      const alpha = inside / 0.018 + 0.5;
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
  animateLayer(transition, 'new(root)', {
    maskSize: ['0px 0px', `${size}px ${size}px`],
    maskPosition: [`${x}px ${y}px`, `${x - size / 2}px ${y - size / 2}px`],
  }, { duration: between(620, 700), easing: oneOf(['cubic-bezier(.4,0,.5,1)', 'cubic-bezier(.3,.1,.6,1)', 'cubic-bezier(.55,.05,.6,.95)']) });
  transition.finished.finally(prepareInk);
  return transition;
}

const GLYPHS = [...'abcdefghijklmnopqrstuvwxyz0123456789#%&=+/!:'];
let glyphWidths = null;

// Stand-ins about as wide as the real letter, so scrambled letters do not run into each other.
function standIns(letter, cache) {
  if (cache.has(letter)) return cache.get(letter);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = '700 100px "Mozilla Headline", system-ui, sans-serif';
  const width = (glyph) => ctx.measureText(glyph).width;
  glyphWidths ??= GLYPHS.map((glyph) => [glyph, width(glyph)]);
  const real = width(letter);
  const byFit = [...glyphWidths].sort((a, b) => Math.abs(a[1] - real) - Math.abs(b[1] - real));
  const list = byFit.slice(0, 7).map(([glyph]) => glyph);
  cache.set(letter, list);
  return list;
}

let endScramble = () => {};

const DECRYPT = { cells: 600, end: 700, stages: 14 };

// Ways the blocks can spread. Each gives a block's turn from its place, both from 0 to 1.
const orders = [
  (x, y, from) => Math.hypot(x - from.x, y - from.y), // out from the cord
  (x, y) => y, // down the page
  (x) => x, // left to right
  (x, y) => Math.hypot(x - 0.5, y - 0.5), // out from the middle
  () => 0, // anywhere
];

// Splits the screen into square blocks and gives each a moment to turn to the new theme.
function planBlocks(x, y) {
  const size = Math.round(between(44, 80));
  const columns = Math.ceil(innerWidth / size);
  const rows = Math.ceil((innerHeight + 120) / size); // phones include the area behind the address bar
  const order = oneOf(orders);
  const from = { x: x / innerWidth, y: y / innerHeight };
  const blocks = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      // The cord changes colour at once, so the blocks behind it always turn first.
      const behindCord = Math.abs((column + 0.5) * size - x) < size && row * size < y + 16;
      blocks.push({ row, column, turn: behindCord ? -1 : order(column / columns, row / rows, from) + between(0, 0.45) });
    }
  }
  [...blocks].sort((a, b) => a.turn - b.turn).forEach((block, i) => {
    block.stage = 1 + Math.floor((i / blocks.length) * DECRYPT.stages);
  });
  const shape = (stage) => {
    let path = '';
    for (const b of blocks) if (b.stage <= stage) path += `M${b.column * size} ${b.row * size}h${size}v${size}h${-size}z`;
    return `path("${path || 'M0 0z'}")`;
  };
  return {
    frames: Array.from({ length: DECRYPT.stages + 1 }, (_, stage) => ({ clipPath: shape(stage), easing: 'step-end' })),
    turnsAt(px, py) {
      const block = blocks[Math.floor(py / size) * columns + Math.floor(px / size)];
      return ((block?.stage ?? 0) / DECRYPT.stages) * DECRYPT.cells;
    },
  };
}

// The new theme arrives block by block, with its titles still scrambled. Letters settle as the last blocks turn.
function decrypt(change, x, y) {
  const plan = planBlocks(x, y);
  const transition = document.startViewTransition(() => {
    change();
    scramble(DECRYPT.end, plan.turnsAt);
  });
  animateLayer(transition, 'new(root)', plan.frames, { duration: DECRYPT.cells });
  // Keeps the transition open until the last letter has settled.
  animateLayer(transition, 'new(root)', { opacity: [1, 1] }, { duration: DECRYPT.end });
  transition.finished.finally(() => endScramble());
  return transition;
}

// Real titles stay in place, transparent and readable by screen readers. The scrambled letters are
// a separate hidden layer, each fixed over the letter it stands for, so nothing on the page moves.
function scramble(duration, turnsAt) {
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
        lineHeight: `${box.height}px`, fontSize: style.fontSize, fontWeight: style.fontWeight,
      });
      letters.push({ span, real: value[i], glyphs: standIns(value[i], cache), settle: Math.min(duration - 40, turnsAt(box.left, box.top) + between(110, 260)) });
      layer.append(span);
    }
  }
  const begin = performance.now();
  let frame = 0;
  let drawn = -Infinity;
  const draw = (now) => {
    const time = now - begin;
    if (now - drawn > 55) {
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
