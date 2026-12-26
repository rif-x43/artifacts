// Hovering floods a button or card with colour in growing circles. Where they start is random,
// and the same kind of start never comes twice in a row. base.css draws the circles.
const HOSTS = '.button, .chip:not([aria-pressed=true]), .card, .field';
const SPOTS = 5; // circles that base.css can draw at once

const random = (low, high) => low + Math.random() * (high - low);
const starts = {
  pointer: (w, h, at) => [at],
  corner: (w, h) => [{ x: Math.random() < 0.5 ? 0 : w, y: Math.random() < 0.5 ? 0 : h }],
  sides: (w, h) => [{ x: 0, y: random(0, h) }, { x: w, y: random(0, h) }],
  bubbles: (w, h) => Array.from({ length: SPOTS }, (_, i) => ({ x: ((i + random(0.1, 0.9)) / SPOTS) * w, y: random(0, h) })),
};
let last = '';

// How far each circle must grow so that together they cover the whole box.
function reach(spots, w, h) {
  let far = 0;
  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 6; j++) {
      far = Math.max(far, Math.min(...spots.map((s) => Math.hypot(s.x - (i / 12) * w, s.y - (j / 6) * h))));
    }
  }
  return far * 1.1 + 4;
}

// Sets where the next flood of this element starts. Without a kind, picks one at random.
export function aimFlood(el, clientX, clientY, kind) {
  const box = el.getBoundingClientRect();
  if (!kind) {
    const others = Object.keys(starts).filter((name) => name !== last);
    kind = last = others[Math.floor(Math.random() * others.length)];
  }
  const spots = starts[kind](box.width, box.height, { x: clientX - box.left, y: clientY - box.top });
  for (let i = 0; i < SPOTS; i++) {
    const { x, y } = spots[i] ?? spots[0];
    el.style.setProperty(`--x${i}`, `${x}px`);
    el.style.setProperty(`--y${i}`, `${y}px`);
  }
  el.style.setProperty('--far', `${reach(spots, box.width, box.height)}px`);
}

export function startHovers() {
  let lit = null;
  function light(el, e) {
    if (el === lit) return;
    lit?.classList.remove('lit');
    lit = el;
    if (!el) return;
    // A field only lights the round spot behind its icon. The whole field floods when it is copied.
    const spot = el.querySelector('.spot');
    if (!el.classList.contains('copied')) aimFlood(el.matches('.field') && spot ? spot : el, e.clientX, e.clientY);
    el.classList.add('lit');
  }
  document.addEventListener('pointerover', (e) => light(e.target.closest?.(HOSTS) ?? null, e));
  document.documentElement.addEventListener('pointerleave', () => light(null));
  document.addEventListener('pointercancel', () => light(null));
  document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') light(null); });
}
