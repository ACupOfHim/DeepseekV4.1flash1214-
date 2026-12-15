/* 03 — RIPPLE / 涟漪
 * A field of light points laid out like still water. Moving the lens wakes small
 * ripples; holding gathers a pulse; releasing drops a heavy stone. Waves from
 * every source interfere, brightening the points where crests meet.
 */

import { TAU, clamp, lerp, mulberry32, randRange, clearCanvas, fillOpaque, drawGlow } from '../util.js';

export function createRipple(ctx, { width, height, seed, palette, params, compact = false, printMode = false }) {
  const w = width;
  const h = height;
  let pal = palette;
  const portrait = w < h * 0.86;
  const unit = clamp(Math.min(w, h) / 900, 0.62, 1.55);
  const rng = mulberry32(seed ^ 0x7111);
  const p = { ...params };
  let t = 0;
  let energyMul = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);
  const trailNorm = () => clamp(p.trail / 100);
  const sourceLifeMul = () => lerp(0.55, 1.7, trailNorm());

  const focus = {
    x: w * (printMode ? 0.52 : compact ? (portrait ? 0.5 : 0.58) : portrait ? 0.53 : 0.65),
    y: h * (printMode ? 0.46 : compact ? (portrait ? 0.36 : 0.44) : portrait ? 0.38 : 0.46),
  };

  const pointer = { x: -9999, y: -9999, px: -9999, py: -9999, active: false, pressing: false, speed: 0, lastT: 0, pressT: 0, pressX: 0, pressY: 0, wakeT: 0, holdEmit: 0 };
  const sources = [];
  const pulses = [];
  const flashes = [];
  const sparks = [];
  const motes = [];

  // ── Point field ───────────────────────────────────────────────────────────
  // A regular lattice, rebuilt when density changes. A seeded jitter keeps it
  // organic without turning it into confetti.
  const baseSpacing = compact ? 26 : portrait ? 25 : 32;
  let dots = [];
  let spacing = baseSpacing;

  function buildDots(density) {
    const gridRng = mulberry32(seed ^ 0x3333);
    spacing = baseSpacing / Math.sqrt(clamp(density, 0.3, 1.6));
    const cols = Math.ceil(w / spacing) + 1;
    const rows = Math.ceil(h / spacing) + 1;
    const ox = (w - (cols - 1) * spacing) / 2;
    const oy = (h - (rows - 1) * spacing) / 2;
    const next = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        next.push({
          x: ox + c * spacing + randRange(gridRng, -0.13, 0.13) * spacing,
          y: oy + r * spacing + randRange(gridRng, -0.13, 0.13) * spacing,
          jitter: randRange(gridRng, -0.1, 0.1),
          size: randRange(gridRng, 0.8, 1.68) * clamp(unit, 0.78, 1.12),
          phase: randRange(gridRng, 0, TAU),
          twinkle: randRange(gridRng, 0.4, 1.5),
          glow: gridRng() < 0.025,
          depth: 0.62 + 0.55 * clamp((oy + r * spacing) / h, 0, 1),
        });
      }
    }
    dots = next;
  }
  buildDots(p.density);

  for (let i = 0; i < 22; i++) {
    motes.push({
      x: randRange(rng, 0.04, 0.96) * w,
      y: randRange(rng, 0.06, 0.94) * h,
      size: randRange(rng, 8, 34) * clamp(unit, 0.7, 1.1),
      colorT: randRange(rng, 0.1, 0.9),
      phase: randRange(rng, 0, TAU),
      freq: randRange(rng, 0.12, 0.35),
      ax: randRange(rng, 14, 46),
      ay: randRange(rng, 12, 38),
      alpha: randRange(rng, 0.05, 0.15),
    });
  }

  // ── Wave sources ──────────────────────────────────────────────────────────
  function addAmbient(x, y, wavelength, speed, amp, phase) {
    sources.push({
      kind: 'amb',
      x0: x,
      y0: y,
      x,
      y,
      wavelength,
      k: TAU / wavelength,
      omega: (TAU / wavelength) * speed,
      speed,
      amp,
      phase,
      age: randRange(rng, 2, 8),
      life: Infinity,
      decay: randRange(rng, 0.0008, 0.0016),
      driftX: randRange(rng, 0.06, 0.16) * w,
      driftY: randRange(rng, 0.05, 0.13) * h,
      driftF: randRange(rng, 0.09, 0.2),
      driftP: randRange(rng, 0, TAU),
    });
  }

  addAmbient(focus.x, focus.y, randRange(rng, 320, 420), randRange(rng, 66, 88), 1.0, randRange(rng, 0, TAU));
  addAmbient(w * randRange(rng, 0.14, 0.3), h * randRange(rng, 0.22, 0.4), randRange(rng, 280, 370), randRange(rng, 56, 80), 0.76, randRange(rng, 0, TAU));
  addAmbient(w * randRange(rng, 0.72, 0.9), h * randRange(rng, 0.7, 0.9), randRange(rng, 290, 390), randRange(rng, 54, 78), 0.64, randRange(rng, 0, TAU));

  function addWake(x, y, strength, { kind = 'wake', wavelength, speed, life } = {}) {
    // Remove the oldest transient if we're at the cap.
    const transients = sources.filter((s) => s.kind !== 'amb');
    if (transients.length > 9) {
      const oldest = transients.reduce((a, b) => (a.age > b.age ? a : b));
      const idx = sources.indexOf(oldest);
      if (idx >= 0) sources.splice(idx, 1);
    }
    const wl = wavelength || randRange(rng, 150, 215) * (portrait ? 0.85 : 1);
    const sp = (speed || randRange(rng, 200, 300)) * energyMul;
    sources.push({
      kind,
      x,
      y,
      x0: x,
      y0: y,
      wavelength: wl,
      k: TAU / wl,
      omega: (TAU / wl) * sp,
      speed: sp,
      amp: strength,
      phase: randRange(rng, 0, TAU),
      age: 0,
      life: (life || randRange(rng, 1.9, 3.1)) * sourceLifeMul(),
      decay: kind === 'tap' ? 0.0014 : 0.0027,
      driftX: 0,
      driftY: 0,
      driftF: 0,
      driftP: 0,
    });
  }

  function spawnWake(x, y, strength) {
    addWake(x, y, strength * randRange(rng, 0.8, 1.2), { kind: 'wake' });
  }

  function emitPress(now) {
    const hold = clamp((now - pointer.pressT) / 1000, 0, 3.2);
    const amp = 0.5 + hold * 0.46;
    addWake(pointer.x, pointer.y, amp, {
      kind: 'press',
      wavelength: randRange(rng, 155, 200) * (portrait ? 0.85 : 1),
      speed: randRange(rng, 190, 250),
      life: randRange(rng, 1.6, 2.4),
    });
    return hold;
  }

  // ── Pointer ───────────────────────────────────────────────────────────────
  function pointerMove(x, y, active = true) {
    const now = performance.now();
    if (pointer.lastT) {
      const elapsed = clamp((now - pointer.lastT) / 1000, 0.001, 0.08);
      const dx = x - pointer.px;
      const dy = y - pointer.py;
      const moved = Math.hypot(dx, dy);
      if (Number.isFinite(moved)) {
        pointer.speed = lerp(pointer.speed, moved / elapsed, 0.3);
        if (active && now - pointer.wakeT > 48 && moved > 3) {
          pointer.wakeT = now;
          const strength = clamp(0.32 + pointer.speed * 0.0009, 0.32, 1.15);
          spawnWake(x, y, strength);
        }
      }
    }
    pointer.x = x;
    pointer.y = y;
    pointer.px = x;
    pointer.py = y;
    pointer.active = active;
    pointer.lastT = now;
  }

  function pointerDown(x, y) {
    pointer.x = x;
    pointer.y = y;
    pointer.px = x;
    pointer.py = y;
    pointer.active = true;
    pointer.pressing = true;
    pointer.pressT = performance.now();
    pointer.holdEmit = 0;
    pointer.pressX = x;
    pointer.pressY = y;
    emitPress(pointer.pressT);
  }

  function pointerUp(x, y) {
    if (!pointer.pressing) return;
    pointer.pressing = false;
    const now = performance.now();
    const hold = clamp((now - pointer.pressT) / 1000, 0, 3.2);
    pointer.x = x;
    pointer.y = y;
    // Release: retire the gathered press ripples, then drop one heavy stone.
    for (let i = sources.length - 1; i >= 0; i--) {
      if (sources[i].kind === 'press') sources.splice(i, 1);
    }
    const strength = 1.35 + Math.min(0.9, hold * 0.5);
    addWake(x, y, strength, {
      kind: 'tap',
      wavelength: 260 * (portrait ? 0.82 : 1),
      speed: 250,
      life: 3.6 + hold * 0.45,
    });
    // A second, slower ring gives the release some weight.
    addWake(x, y, strength * 0.45, {
      kind: 'tap',
      wavelength: 400 * (portrait ? 0.82 : 1),
      speed: 190,
      life: 4.4 + hold * 0.4,
    });
    flashes.push({ x, y, age: 0, life: 0.7, size: Math.min(w, h) * 0.44, strength: 0.55 + Math.min(0.45, hold * 0.3) });
    const ringDelay = 0;
    const count = 12 + Math.min(18, Math.floor(hold * 12));
    for (let i = 0; i < count; i++) {
      const a = randRange(rng, 0, TAU);
      const v = randRange(rng, 40, 260);
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: -ringDelay,
        life: randRange(rng, 0.6, 1.5),
        size: randRange(rng, 0.8, 2.4) * clamp(unit, 0.8, 1.1),
        colorT: randRange(rng, 0.05, 0.9),
      });
    }
  }

  function pointerLeave() {
    pointer.pressing = false;
    pointer.active = false;
    pointer.speed = 0;
  }

  // ── Simulation ────────────────────────────────────────────────────────────
  function step(dt) {
    t += dt;
    // Drift ambient sources; age the transients.
    for (let i = sources.length - 1; i >= 0; i--) {
      const s = sources[i];
      s.age += dt;
      if (s.kind === 'amb') {
        s.x = s.x0 + Math.sin(t * s.driftF + s.driftP) * s.driftX;
        s.y = s.y0 + Math.cos(t * s.driftF * 0.82 + s.driftP * 1.6) * s.driftY;
      } else if (s.age >= s.life) {
        sources.splice(i, 1);
      }
    }
    if (pointer.pressing && pointer.active) {
      const now = performance.now();
      if (now - pointer.holdEmit > 135) {
        pointer.holdEmit = now;
        emitPress(now);
      }
      pointer.pressX = pointer.x;
      pointer.pressY = pointer.y;
    }
    for (let i = pulses.length - 1; i >= 0; i--) {
      pulses[i].age += dt;
      if (pulses[i].age >= pulses[i].life) pulses.splice(i, 1);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.age += dt;
      if (sp.age < 0) continue;
      if (sp.age >= sp.life) {
        sparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= Math.exp(-2.4 * dt);
      sp.vy *= Math.exp(-2.4 * dt);
    }
  }

  // ── Drawing ───────────────────────────────────────────────────────────────
  function draw() {
    clearCanvas(ctx, w, h, pal.bg);

    // Ambient colour wash (single layer per frame — no accumulation, no banding).
    const breath = 0.9 + 0.1 * Math.sin(t * 0.45);
    drawGlow(ctx, pal.soft(0.16, 256), focus.x, focus.y, Math.min(w, h) * 1.25 * breath, 0.3);
    drawGlow(ctx, pal.soft(0.66, 256), w * 0.18, h * 0.86, Math.max(w, h) * 0.9, 0.24);

    // Motes floating above the field.
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const mx = m.x + Math.sin(t * m.freq + m.phase) * m.ax;
      const my = m.y + Math.cos(t * m.freq * 0.8 + m.phase * 1.5) * m.ay;
      const tw = 0.6 + 0.4 * Math.sin(t * m.freq * 2.1 + m.phase);
      drawGlow(ctx, pal.sprite(m.colorT, 64), mx, my, m.size * 2.2, m.alpha * tw);
    }

    const dim = 0.72 + 0.28 * energyMul;

    // Prepare active wave sources (snapshot positions).
    const active = [];
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i];
      let env = 1;
      let sx = s.x;
      let sy = s.y;
      let age = s.age;
      if (s.kind === 'amb') {
        env = 0.8 + 0.2 * Math.sin(t * 0.37 + s.phase);
        age = t + s.phase * 0.2;
        env *= dim;
      } else {
        const u = clamp(s.age / s.life);
        env = Math.pow(1 - u, 1.45) * Math.min(1, s.age / 0.12);
        if (s.kind === 'tap') env *= 1.35;
        if (env <= 0.01) continue;
      }
      active.push({ x: sx, y: sy, k: s.k, omega: s.omega, phase: s.phase, age, amp: s.amp * env * dim, decay: s.decay });
    }

    // Field.
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      let dxSum = 0;
      let dySum = 0;
      let e = 0;
      let sum = 0;
      for (let s = 0; s < active.length; s++) {
        const src = active[s];
        const dx = d.x - src.x;
        const dy = d.y - src.y;
        const r2 = dx * dx + dy * dy;
        const r = Math.sqrt(r2) + 0.001;
        const env = src.amp * Math.exp(-r * src.decay);
        if (env < 0.012) continue;
        const wv = Math.sin(r * src.k - src.omega * src.age + src.phase);
        const disp = wv * env * 20 * d.depth;
        dxSum += (dx / r) * disp;
        dySum += (dy / r) * disp;
        e += Math.abs(wv) * env;
        sum += wv * env;
      }
      // A slow swell ensures the water is never completely still.
      const swell = Math.sin(d.x * 0.005 + d.y * 0.0047 + t * 0.55 + d.phase) * 0.055;
      sum += swell;
      e += Math.abs(swell) * 0.4;
      const px = d.x + dxSum;
      const py = d.y + dySum;
      const en = clamp(e * 1.05, 0, 1.3);
      const tw = 0.72 + 0.28 * Math.sin(t * d.twinkle + d.phase);
      const alpha = clamp(0.34 + en * 0.62 + tw * 0.06, 0, 1) * (0.75 + 0.28 * d.depth);
      const size = d.size * (0.85 + en * 1.35) * (0.88 + tw * 0.12) * d.depth;
      const colorT = clamp(
        0.1 + 0.82 * clamp(0.34 + sum * 0.62 + (d.x / w - 0.5) * 0.5 + (d.y / h - 0.5) * 0.22 + d.jitter * 0.5, 0, 1),
        0.02,
        0.98
      );
      if (d.glow || en > 0.28) {
        drawGlow(
          ctx,
          pal.sprite(colorT, 64),
          px,
          py,
          (8 + en * 22 + d.size * 6) * d.depth * (0.8 + tw * 0.3),
          clamp((en - 0.16) * 0.48, 0, 0.5) * (0.7 + tw * 0.3) + (d.glow ? 0.06 : 0)
        );
      }
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(colorT, alpha);
      ctx.arc(px, py, size, 0, TAU);
      ctx.fill();
    }

    // Press halo while the shutter is open.
    if (pointer.pressing) {
      const hold = clamp((performance.now() - pointer.pressT) / 1000, 0, 3.2);
      const hx = pointer.x;
      const hy = pointer.y;
      drawGlow(ctx, pal.sprite(0.15, 64), hx, hy, 60 + hold * 80, 0.22 + hold * 0.08);
    }

    // Sparks thrown by a release.
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      if (sp.age < 0) continue;
      const u = clamp(sp.age / sp.life);
      const a = Math.pow(1 - u, 1.7);
      drawGlow(ctx, pal.sprite(sp.colorT, 64), sp.x, sp.y, sp.size * 10, 0.24 * a);
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(sp.colorT, 0.9 * a);
      ctx.arc(sp.x, sp.y, sp.size, 0, TAU);
      ctx.fill();
    }

    // Release flash.
    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      const u = clamp(fl.age / fl.life);
      const a = Math.pow(1 - u, 2.2) * fl.strength;
      drawGlow(ctx, pal.soft(0.13, 256), fl.x, fl.y, fl.size * (0.4 + u * 0.9), a * 0.42);
    }
  }

  // First light: let ambient waves travel a little before showing.
  fillOpaque(ctx, w, h, pal.bg);
  for (let i = 0; i < (printMode ? 18 : 34); i++) {
    step(1 / 60);
    if (i === 0) draw();
  }
  draw();

  return {
    update(dt) {
      const d = clamp(dt, 0.001, 0.04);
      step(d);
      draw();
    },
    pointerMove,
    pointerLeave,
    pointerDown,
    pointerUp,
    setPalette(next) {
      pal = next;
    },
    setParams(next) {
      const prevDensity = p.density;
      Object.assign(p, next);
      energyMul = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);
      if (Math.abs(prevDensity - p.density) > 0.5) buildDots(p.density);
    },
  };
}
