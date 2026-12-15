/* 02 — ORBIT / 星图
 * A slow spiral galaxy of light. Every grain rides a tilted orbit; the pointer
 * acts as a passing gravity well, and a tap sends a shockwave through the dust.
 * Particles carry damped spring offsets so the whole field can be bent, then
 * settles back into its mathematical orbit.
 */

import { TAU, clamp, lerp, mulberry32, randRange, fadeCanvas, fillOpaque, drawGlow, easeOutCubic } from '../util.js';

export function createOrbit(ctx, { width, height, seed, palette, params, compact = false, printMode = false }) {
  const w = width;
  const h = height;
  let pal = palette;
  const portrait = w < h * 0.86;
  const unit = clamp(Math.min(w, h) / 900, 0.62, 1.55);
  const areaK = clamp(Math.sqrt((w * h) / (1440 * 900)), 0.75, 1.8);
  const rng = mulberry32(seed ^ 0x0b17);

  const p = { ...params };
  let t = 0;
  let speedMul = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);
  const getFade = () => {
    const tr = clamp(p.trail / 100);
    return lerp(0.3, 0.065, tr * tr * (3 - 2 * tr));
  };
  let fadeAlpha = getFade();

  const focus = {
    x: w * (printMode ? 0.53 : compact ? (portrait ? 0.5 : 0.58) : portrait ? 0.52 : 0.675) + randRange(rng, -0.03, 0.03) * w,
    y: h * (printMode ? 0.48 : compact ? (portrait ? 0.44 : 0.44) : portrait ? 0.38 : 0.455) + randRange(rng, -0.03, 0.03) * h,
  };
  const baseR = printMode ? Math.min(w * 0.5, h * 0.69) : Math.min(w * (portrait ? 0.68 : 0.58), h * (portrait ? 0.5 : 0.6));
  const tilt = randRange(rng, -0.62, -0.12);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const flat = randRange(rng, 0.44, 0.62);
  const dir = rng() < 0.5 ? 1 : -1;
  const arms = 2 + Math.floor(rng() * 2);
  const spiral = dir * randRange(rng, 2.1, 3.3);
  const haloShift = randRange(rng, 0, TAU);

  const baseDust = compact ? 260 : Math.round((portrait ? 500 : 980) * areaK);
  const baseBright = compact ? 20 : Math.round((portrait ? 26 : 42) * areaK);
  const maxDust = Math.ceil(baseDust * 1.6);
  const maxBright = Math.ceil(baseBright * 1.6);
  const maxStatic = compact ? 52 : Math.round((portrait ? 60 : 96) * areaK);

  const pointer = { x: -9999, y: -9999, active: false, speed: 0, px: -9999, py: -9999, lastT: 0 };
  let pressing = false;
  let pressAmt = 0;
  let pressT = 0;
  const dust = [];
  const bright = [];
  const staticStars = [];
  const bursts = [];
  const pulses = [];
  const flashes = [];

  for (let i = 0; i < maxStatic; i++) {
    staticStars.push({
      x: randRange(rng, 0, 1) * w,
      y: randRange(rng, 0, 1) * h,
      size: randRange(rng, 0.5, 1.5),
      colorT: randRange(rng, 0.15, 0.95),
      alpha: randRange(rng, 0.05, 0.14),
      phase: randRange(rng, 0, TAU),
      freq: randRange(rng, 0.5, 1.8),
      glow: rng() < 0.08,
    });
  }

  function makeOrbitParticle({ brightOne = false } = {}) {
    const onArm = rng() < (brightOne ? 0.8 : 0.82);
    let r;
    let theta;
    if (onArm) {
      r = brightOne ? randRange(rng, 0.2, 1.06) : 0.09 + 0.97 * Math.pow(rng(), 0.82);
      const arm = Math.floor(rng() * arms);
      theta = (arm / arms) * TAU + r * spiral + randRange(rng, -0.34, 0.34) * (0.35 + r * 0.7);
    } else {
      r = brightOne ? randRange(rng, 0.3, 1.1) : 0.16 + 1.02 * rng();
      theta = randRange(rng, 0, TAU);
    }
    const colT = clamp(brightOne ? 0.03 + r * 0.68 + randRange(rng, -0.12, 0.16) : 0.06 + r * 0.72 + randRange(rng, -0.17, 0.17));
    return {
      r,
      theta,
      omega: dir * (0.15 + 0.46 / (r + 0.24)),
      wobbleAmp: randRange(rng, 0.01, 0.07),
      wobbleFreq: randRange(rng, 0.35, 1.1),
      phase: randRange(rng, 0, TAU),
      colorT: colT,
      size: brightOne ? randRange(rng, 1.1, 2.3) * clamp(unit, 0.8, 1.15) : randRange(rng, 0.62, 2.0) * clamp(unit, 0.78, 1.12),
      alpha: brightOne ? randRange(rng, 0.48, 0.88) : randRange(rng, 0.22, 0.58),
      glow: brightOne ? true : rng() < 0.26,
      flare: brightOne ? randRange(rng, 0.55, 1.4) : 0,
      twinklePhase: randRange(rng, 0, TAU),
      twinkleFreq: randRange(rng, 0.6, 2.4),
      ox: 0,
      oy: 0,
      vx: 0,
      vy: 0,
      x: 0,
      y: 0,
      spark: brightOne ? randRange(rng, 0.6, 1.2) : 0,
    };
  }

  for (let i = 0; i < maxDust; i++) dust.push(makeOrbitParticle());
  for (let i = 0; i < maxBright; i++) bright.push(makeOrbitParticle({ brightOne: true }));

  function orbitXY(q, time) {
    const ang = q.theta + time * q.omega * speedMul + Math.sin(time * q.wobbleFreq + q.phase) * q.wobbleAmp;
    const rad = q.r * baseR * (1 + Math.sin(time * q.wobbleFreq * 0.7 + q.phase) * 0.018);
    const ex = Math.cos(ang) * rad;
    const ey = Math.sin(ang) * rad * flat;
    q.x = focus.x + ex * ct - ey * st + q.ox;
    q.y = focus.y + ex * st + ey * ct + q.oy;
  }

  function applyGravity(q, dt, strength = 1) {
    if (!q._x) q._x = q.x;
    if (pointer.active) {
      const dx = pointer.x - q.x;
      const dy = pointer.y - q.y;
      const dist = Math.hypot(dx, dy) + 1;
      const reach = Math.min(w, h) * (0.58 + pressAmt * 0.16) + 90;
      if (dist < reach) {
        const f = 1 - dist / reach;
        const acc = (f * f * (260 + Math.min(900, pointer.speed * 0.32)) * strength * (1 + pressAmt * 2.1)) / (0.4 + q.r);
        q.vx += (dx / dist) * acc * dt + (-dy / dist) * acc * 0.28 * dt;
        q.vy += (dy / dist) * acc * dt + (dx / dist) * acc * 0.28 * dt;
      }
    }
    // Damped spring back to the mathematical orbit.
    q.vx += -q.ox * 18 * dt;
    q.vy += -q.oy * 18 * dt;
    const damp = Math.exp(-2.6 * dt);
    q.vx *= damp;
    q.vy *= damp;
    q.ox += q.vx * dt;
    q.oy += q.vy * dt;
    const maxOff = Math.min(w, h) * 0.4;
    const off = Math.hypot(q.ox, q.oy);
    if (off > maxOff) {
      q.ox = (q.ox / off) * maxOff;
      q.oy = (q.oy / off) * maxOff;
    }
  }

  function step(dt) {
    t += dt;
    pressAmt += ((pressing ? 1 : 0) - pressAmt) * (1 - Math.exp(-6 * dt));
    for (let i = 0; i < dust.length; i++) {
      const q = dust[i];
      orbitXY(q, t);
      applyGravity(q, dt, 1);
    }
    for (let i = 0; i < bright.length; i++) {
      const q = bright[i];
      orbitXY(q, t);
      applyGravity(q, dt, 1.15);
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dt;
      if (b.age >= b.life) {
        bursts.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.exp(-1.8 * dt);
      b.vy *= Math.exp(-1.8 * dt);
      b.vx += -b.ox * 6 * dt;
      b.vy += -b.oy * 6 * dt;
    }
    for (let i = pulses.length - 1; i >= 0; i--) {
      pulses[i].age += dt;
      if (pulses[i].age >= pulses[i].life) pulses.splice(i, 1);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
    }
  }

  function draw() {
    fadeAlpha = getFade();
    fadeCanvas(ctx, w, h, pal.bg, fadeAlpha);

    // Far stars — barely there, like dust on the lens.
    for (let i = 0; i < staticStars.length; i++) {
      const s = staticStars[i];
      const tw = 0.55 + 0.45 * Math.sin(t * s.freq * 0.7 + s.phase);
      const a = s.alpha * tw;
      if (s.glow) drawGlow(ctx, pal.sprite(s.colorT, 64), s.x, s.y, s.size * 14, a * 0.9);
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(s.colorT, a * 1.5);
      ctx.arc(s.x, s.y, s.size, 0, TAU);
      ctx.fill();
    }

    // Celestial rings — an astrolabe drawn in light.
    ctx.save();
    ctx.translate(focus.x, focus.y);
    ctx.rotate(tilt);
    const ringDefs = [
      { r: 0.29, a: 0.05, dash: [1.5, 6], speed: 0.18 },
      { r: 0.46, a: 0.07, dash: [2, 7], speed: -0.12 },
      { r: 0.66, a: 0.045, dash: [], speed: 0, solid: true },
      { r: 0.86, a: 0.055, dash: [1.5, 9], speed: 0.1 },
      { r: 1.04, a: 0.03, dash: [], speed: 0, solid: true },
    ];
    for (const ring of ringDefs) {
      const rx = baseR * ring.r;
      const ry = rx * flat;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.45, ring.a);
      ctx.lineWidth = 0.8;
      if (ring.dash.length) {
        ctx.setLineDash(ring.dash);
        ctx.lineDashOffset = -t * ring.speed * 40;
      } else {
        ctx.setLineDash([]);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Radial spokes, barely visible, to anchor the geometry.
    ctx.save();
    ctx.translate(focus.x, focus.y);
    ctx.rotate(tilt);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 0.03 * dir;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * baseR * 0.12, Math.sin(a) * baseR * 0.12 * flat);
      ctx.lineTo(Math.cos(a) * baseR * 0.99, Math.sin(a) * baseR * 0.99 * flat);
      ctx.strokeStyle = pal.rgba(0.35, 0.014);
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    ctx.restore();

    // Galactic core — kept tight so the surrounding dust can breathe.
    const breath = 0.9 + 0.1 * Math.sin(t * 0.5);
    drawGlow(ctx, pal.sprite(0.2, 128), focus.x, focus.y, baseR * 0.58 * breath, 0.06);
    drawGlow(ctx, pal.sprite(0.06, 128), focus.x, focus.y, baseR * 0.23 * breath, 0.17);
    drawGlow(ctx, pal.sprite(0.55, 64), focus.x - baseR * 0.28, focus.y + baseR * 0.12, baseR * 0.28, 0.055);
    // A quiet four-point flare at the heart.
    const flareLen = baseR * 0.42 * breath;
    ctx.strokeStyle = pal.rgba(0.1, 0.09);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(focus.x - flareLen, focus.y);
    ctx.lineTo(focus.x + flareLen, focus.y);
    ctx.moveTo(focus.x, focus.y - flareLen * 0.62);
    ctx.lineTo(focus.x, focus.y + flareLen * 0.62);
    ctx.stroke();

    // Halo dust first.
    const densityFactor = clamp(p.density / 100, 0.3, 1.6);
    const activeDust = Math.max(20, Math.round(baseDust * densityFactor));
    const activeBright = Math.max(4, Math.round(baseBright * Math.min(1.6, densityFactor)));
    for (let i = 0; i < activeDust; i++) {
      const q = dust[i];
      const tw = 0.62 + 0.38 * Math.sin(t * q.twinkleFreq + q.twinklePhase);
      const a = q.alpha * tw;
      if (q.glow) {
        drawGlow(ctx, pal.sprite(q.colorT, 64), q.x, q.y, 5 + q.size * 8, a * 0.9);
      }
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(q.colorT, Math.min(0.95, a * 1.35));
      ctx.arc(q.x, q.y, q.size, 0, TAU);
      ctx.fill();
    }

    // Bright stars: glow, core, and a four-point flare.
    for (let i = 0; i < activeBright; i++) {
      const q = bright[i];
      const tw = 0.7 + 0.3 * Math.sin(t * q.twinkleFreq * 0.8 + q.twinklePhase);
      const size = q.size * 6.5 * (0.82 + 0.25 * tw);
      drawGlow(ctx, pal.sprite(lerp(q.colorT, 0.1, 0.35), 64), q.x, q.y, size * 3.2, 0.17 * tw);
      drawGlow(ctx, pal.sprite(0.06, 64), q.x, q.y, size * 1.0, 0.34 * tw);
      const flare = q.size * 8 * q.flare * (0.6 + 0.5 * tw);
      ctx.strokeStyle = pal.rgba(lerp(q.colorT, 0.04, 0.55), 0.24 * tw);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(q.x - flare, q.y);
      ctx.lineTo(q.x + flare, q.y);
      ctx.moveTo(q.x, q.y - flare * 0.72);
      ctx.lineTo(q.x, q.y + flare * 0.72);
      ctx.stroke();
      if (q.flare > 1.05) {
        ctx.strokeStyle = pal.rgba(lerp(q.colorT, 0.04, 0.55), 0.07 * tw);
        ctx.beginPath();
        const d = flare * 0.46;
        ctx.moveTo(q.x - d, q.y - d);
        ctx.lineTo(q.x + d, q.y + d);
        ctx.moveTo(q.x + d, q.y - d);
        ctx.lineTo(q.x - d, q.y + d);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(lerp(q.colorT, 0.02, 0.7), 0.62 * tw);
      ctx.arc(q.x, q.y, q.size * 0.78, 0, TAU);
      ctx.fill();
    }

    // Exposure halo while the shutter is held.
    if (pointer.active && pressAmt > 0.01) {
      const hold = pressing ? clamp((performance.now() - pressT) / 1000, 0, 3.2) : 0;
      drawGlow(ctx, pal.sprite(0.12, 64), pointer.x, pointer.y, 80 + hold * 118 + pressAmt * 30, 0.085 * pressAmt + hold * 0.06);
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 24 + hold * 22, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.15, 0.16 * pressAmt);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 40 + hold * 30, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.55, 0.09 * pressAmt);
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Shockwave motes.
    for (let i = 0; i < bursts.length; i++) {
      const b = bursts[i];
      const u = clamp(b.age / b.life);
      const a = Math.pow(1 - u, 1.6);
      drawGlow(ctx, pal.sprite(b.colorT, 64), b.x, b.y, b.size * (0.7 + (1 - u) * 0.9), 0.12 * a);
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(b.colorT, 0.65 * a);
      ctx.arc(b.x, b.y, b.size * 0.22, 0, TAU);
      ctx.fill();
    }

    // Rings from a tap.
    for (let i = 0; i < pulses.length; i++) {
      const pulse = pulses[i];
      const u = clamp(pulse.age / pulse.life);
      const r = easeOutCubic(u) * pulse.radius;
      const a = Math.pow(1 - u, 2.1) * 0.3;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, r, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.4, a);
      ctx.lineWidth = lerp(2, 0.6, u);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, r * 0.7, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.12, a * 0.5);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      const u = clamp(fl.age / fl.life);
      const a = Math.pow(1 - u, 2.2);
      drawGlow(ctx, pal.soft(0.12, 256), fl.x, fl.y, fl.size * (0.3 + u * 0.85), a * 0.3);
    }
  }

  // First light.
  fillOpaque(ctx, w, h, pal.bg);
  const warmup = printMode ? 8 : compact ? 8 : 16;
  for (let i = 0; i < warmup; i++) {
    step(1 / 60);
    draw();
  }

  return {
    update(dt) {
      const d = clamp(dt, 0.001, 0.04);
      step(d);
      draw();
    },
    pointerMove(x, y, active = true) {
      const now = performance.now();
      if (pointer.lastT) {
        const elapsed = clamp((now - pointer.lastT) / 1000, 0.001, 0.08);
        const dx = x - pointer.px;
        const dy = y - pointer.py;
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
          pointer.speed = lerp(pointer.speed, Math.hypot(dx, dy) / elapsed, 0.3);
        }
      }
      pointer.x = x;
      pointer.y = y;
      pointer.px = x;
      pointer.py = y;
      pointer.active = active;
      pointer.lastT = now;
    },
    pointerLeave() {
      pressing = false;
      pointer.active = false;
      pointer.speed = 0;
    },
    pointerDown(x, y) {
      pointer.x = x;
      pointer.y = y;
      pointer.px = x;
      pointer.py = y;
      pointer.active = true;
      pressing = true;
      pressT = performance.now();
      pointer.lastT = pressT;
      pointer.speed = 0;
    },
    pointerUp(x, y) {
      if (!pressing) return;
      pressing = false;
      const hold = clamp((performance.now() - pressT) / 1000, 0, 3.2);
      const power = 1 + Math.min(1.3, hold * 0.8);
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
      const reach = Math.min(w, h) * (0.48 + Math.min(0.1, hold * 0.06)) + 80;
      pulses.push({ x, y, age: 0, life: 1.5, radius: Math.max(w, h) * 0.42 * power });
      pulses.push({ x, y, age: 0, life: 2.0, radius: Math.max(w, h) * 0.26 * power });
      flashes.push({ x, y, age: 0, life: 0.6, size: Math.min(w, h) * 0.5 * power });
      const moteCount = 22 + Math.min(26, Math.floor(hold * 18));
      for (let i = 0; i < moteCount; i++) {
        const a = randRange(rng, 0, TAU);
        const v = randRange(rng, 80, 400) * (0.8 + power * 0.3);
        bursts.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          ox: 0,
          oy: 0,
          age: 0,
          life: randRange(rng, 0.7, 1.6),
          colorT: randRange(rng, 0.05, 0.85),
          size: randRange(rng, 7, 26) * clamp(unit, 0.8, 1.1),
        });
      }
      const kick = (q) => {
        const dx = q.x - x;
        const dy = q.y - y;
        const d = Math.hypot(dx, dy) + 1;
        if (d < reach) {
          const f = Math.pow(1 - d / reach, 1.6) * (420 + q.r * 360) * power;
          q.vx += (dx / d) * f;
          q.vy += (dy / d) * f;
        }
      };
      for (let i = 0; i < dust.length; i++) kick(dust[i]);
      for (let i = 0; i < bright.length; i++) kick(bright[i]);
    },
    tap(x, y) {
      this.pointerDown?.(x, y);
      this.pointerUp?.(x, y);
    },
    setPalette(next) {
      pal = next;
    },
    setParams(next) {
      Object.assign(p, next);
      speedMul = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);
      fadeAlpha = getFade();
    },
  };
}
