// The lamp cord: a simulated bead chain with a weighted pull. Runs only while it is moving.
import { reducedMotion } from './reveals.js';

const TOP = { x: 22, y: 5 }; // where the chain leaves the mount, in the drawing's units (1 unit = 1px)
const LENGTH = 61;
const LINKS = 8;
const STRETCH = 28; // furthest it can be pulled down
const SWAY = 20; // furthest it can be pulled sideways
const TAP = 6; // less movement than this is a tap
const PULL = 14; // a drag must go at least this far down to work the switch
const STEP = 1 / 120;
const GRAVITY = 2400;
const SPRING = 900;
const FRICTION = 20;

export function hangCord(cord, onPull) {
  const chain = cord.querySelectorAll('.chain, .beads');
  const weight = cord.querySelector('.pull');
  const nodes = Array.from({ length: LINKS + 1 }, () => ({}));
  const end = nodes[LINKS];
  let length = LENGTH;
  let speed = 0;
  let hand = null; // where the pull is being held
  let frame = 0;
  let clock = 0;
  let spare = 0;

  function hang() {
    nodes.forEach((n, i) => {
      n.x = n.oldX = TOP.x;
      n.y = n.oldY = TOP.y + (LENGTH * i) / LINKS;
    });
    length = LENGTH;
    speed = 0;
  }

  function draw() {
    const path = `M${nodes.map((n) => `${n.x.toFixed(2)} ${n.y.toFixed(2)}`).join('L')}`;
    chain.forEach((c) => c.setAttribute('d', path));
    const before = nodes[LINKS - 1];
    const angle = (Math.atan2(before.x - end.x, end.y - before.y) * 180) / Math.PI;
    weight.setAttribute('transform', `translate(${end.x.toFixed(2)} ${end.y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
  }

  // Moves everything on by one step and returns the largest movement.
  function simulate() {
    if (hand) {
      length = Math.max(LENGTH, Math.hypot(hand.x - TOP.x, hand.y - TOP.y));
      speed = 0;
    } else {
      speed += (-SPRING * (length - LENGTH) - FRICTION * speed) * STEP;
      length += speed * STEP;
    }
    for (const n of nodes) {
      const x = n.x + (n.x - n.oldX) * 0.984;
      const rise = n.y - n.oldY;
      const y = n.y + rise * (rise < 0 ? 0.8 : 0.984) + GRAVITY * STEP * STEP; // a slack chain does not fly up
      [n.oldX, n.oldY, n.x, n.y] = [n.x, n.y, x, y];
    }
    const link = length / LINKS;
    for (let pass = 0; pass < 16; pass++) {
      Object.assign(nodes[0], TOP);
      if (hand) {
        end.x = hand.x;
        end.y = hand.y;
      }
      for (let i = 0; i < LINKS; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const gap = Math.hypot(dx, dy) || 1;
        const share = i + 1 === LINKS ? 0.85 : 0.5; // the weight is heavier than a link, so it moves less
        const fix = (gap - link) / gap;
        a.x += dx * fix * share;
        a.y += dy * fix * share;
        b.x -= dx * fix * (1 - share);
        b.y -= dy * fix * (1 - share);
      }
    }
    Object.assign(nodes[0], TOP);
    return Math.max(...nodes.map((n) => Math.hypot(n.x - n.oldX, n.y - n.oldY)));
  }

  function tick(now) {
    spare += Math.min((now - clock) / 1000, 0.05);
    clock = now;
    let moved = Infinity;
    for (; spare >= STEP; spare -= STEP) moved = simulate();
    const still = !hand && moved < 0.01 && Math.abs(speed) < 0.5 && Math.abs(length - LENGTH) < 0.1 && Math.abs(end.x - TOP.x) < 0.2;
    if (still) hang();
    draw();
    frame = still ? 0 : requestAnimationFrame(tick);
  }

  function wake() {
    if (frame || reducedMotion.matches) return;
    clock = performance.now();
    spare = 0;
    frame = requestAnimationFrame(tick);
  }

  function work() {
    const box = weight.getBoundingClientRect();
    onPull(box.left + box.width / 2, box.top + box.height / 2);
  }

  // A tap or key press gives the chain a quick tug, a little different each time.
  function tug() {
    work();
    speed = 480 + Math.random() * 120;
    end.oldX += (Math.random() - 0.5) * 2.4;
    wake();
  }

  let start = null;
  let handled = false; // the pointer has already decided, so its click event is ignored

  cord.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY };
    cord.setPointerCapture(e.pointerId);
  });

  cord.addEventListener('pointermove', (e) => {
    if (!start) return;
    const across = e.clientX - start.x;
    const down = e.clientY - start.y;
    if (!hand && Math.hypot(across, down) <= TAP) return;
    // A chain cannot be pushed up: above its resting place the pull just hangs there.
    if (down < 0) {
      hand = null;
      return;
    }
    hand = {
      x: TOP.x + SWAY * Math.tanh(across / (SWAY * 2)),
      y: TOP.y + LENGTH + STRETCH * (1 - Math.exp(-down / STRETCH)),
    };
    wake();
  });

  cord.addEventListener('pointerup', (e) => {
    if (!start) return;
    const across = e.clientX - start.x;
    const down = e.clientY - start.y;
    start = null;
    hand = null;
    handled = true;
    setTimeout(() => { handled = false; }, 80);
    if (Math.hypot(across, down) <= TAP) tug();
    else if (down >= PULL) work();
  });

  cord.addEventListener('pointercancel', () => {
    start = null;
    hand = null;
  });

  // Keyboard and assistive technology arrive here without a pointer.
  cord.addEventListener('click', () => {
    if (handled) handled = false;
    else tug();
  });

  // Brushing past it sets it swinging.
  cord.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || start) return;
    end.oldX -= Math.max(-1, Math.min(1, e.movementX / 12));
    wake();
  });

  reducedMotion.addEventListener('change', () => {
    cancelAnimationFrame(frame);
    frame = 0;
    hang();
    draw();
  });

  hang();
  draw();
}
