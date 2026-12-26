// Faint dot grid behind the site's own pages. Draws only while a dot is moving.
import { reducedMotion } from './reveals.js';

const GAP = 28;
const REACH = 110;
const PUSH = 14;
const NEAREST = 5;
const WAVE = { speed: 0.55, width: 60, push: 12, life: 800 };

export function startDots(canvas) {
  const ctx = canvas.getContext('2d');
  const finePointer = matchMedia('(hover: hover)');
  let dots = [];
  let colours = {};
  let pointer = null;
  let waves = [];
  let frame = 0;
  let previous = 0;

  function readColours() {
    const style = getComputedStyle(document.documentElement);
    colours = { dot: style.getPropertyValue('--dot'), yellow: style.getPropertyValue('--yellow') };
  }

  let size = '';
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    // A phone's address bar sliding away resizes the window but not the grid, so there is nothing to redo.
    const now = `${width} ${height} ${devicePixelRatio}`;
    if (now === size) return;
    size = now;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    dots = [];
    for (let y = (height % GAP) / 2; y <= height; y += GAP) {
      for (let x = (width % GAP) / 2; x <= width; x += GAP) dots.push({ x, y, dx: 0, dy: 0, far: Infinity });
    }
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    ctx.fillStyle = colours.dot;
    for (const d of dots) ctx.fillRect(d.x + d.dx - 1, d.y + d.dy - 1, 2, 2);
    if (!pointer) return;
    const near = dots.filter((d) => d.far < REACH).sort((a, b) => a.far - b.far).slice(0, NEAREST);
    ctx.fillStyle = colours.yellow;
    for (const d of near) ctx.fillRect(d.x + d.dx - 2, d.y + d.dy - 2, 4, 4);
  }

  function step(now) {
    const ease = 1 - Math.exp(-Math.min(now - previous, 50) / 70);
    previous = now;
    waves = waves.filter((w) => now - w.start < WAVE.life);
    let moving = waves.length > 0;
    for (const d of dots) {
      let toX = 0;
      let toY = 0;
      if (pointer) {
        const x = d.x - pointer.x;
        const y = d.y - pointer.y;
        d.far = Math.hypot(x, y);
        if (d.far < REACH && d.far > 0) {
          const force = (PUSH * (1 - d.far / REACH)) / d.far;
          toX = x * force;
          toY = y * force;
        }
      }
      for (const w of waves) {
        const x = d.x - w.x;
        const y = d.y - w.y;
        const far = Math.hypot(x, y) || 1;
        const age = now - w.start;
        const off = Math.abs(far - age * WAVE.speed) / WAVE.width;
        if (off < 1) {
          const force = (WAVE.push * (1 - off) * (1 - age / WAVE.life)) / far;
          toX += x * force;
          toY += y * force;
        }
      }
      d.dx += (toX - d.dx) * ease;
      d.dy += (toY - d.dy) * ease;
      if (Math.abs(toX - d.dx) + Math.abs(toY - d.dy) > 0.05) moving = true;
      else [d.dx, d.dy] = [toX, toY];
    }
    draw();
    frame = moving ? requestAnimationFrame(step) : 0;
  }

  function wake() {
    if (frame || document.hidden || reducedMotion.matches) return;
    previous = performance.now();
    frame = requestAnimationFrame(step);
  }

  function rest() {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = null;
    waves = [];
    for (const d of dots) d.dx = d.dy = 0;
    draw();
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !finePointer.matches || reducedMotion.matches) return;
    pointer = { x: e.clientX, y: e.clientY };
    wake();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer = null; wake(); });
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || reducedMotion.matches) return;
    waves.push({ x: e.clientX, y: e.clientY, start: performance.now() });
    wake();
  }, { passive: true });
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  reducedMotion.addEventListener('change', rest);
  document.addEventListener('themechange', () => { readColours(); draw(); });

  readColours();
  resize();
}
