/* 01 — SILK / 流光
 * Luminous ribbons advected through a hand-built vector field. A bright vortex
 * sits off-centre; the pointer adds a second, travelling vortex, and every click
 * drops a ring of light into the flow.
 */

import { TAU, clamp, lerp, mulberry32, randRange, fadeCanvas, fillOpaque, drawGlow, easeOutCubic } from '../util.js';

export function createSilk(ctx, { width, height, seed, palette, params, compact = false, printMode = false }) {
  const w = width;
  const h = height;
  let pal = palette;
  const portrait = w < h * 0.86;
  const areaScale = clamp(Math.sqrt((w * h) / (1440 * 900)), 0.62, 1.45);
  const unit = clamp(Math.min(w, h) / 900, 0.62, 1.55);

  const rng = mulberry32(seed ^ 0x51a7);
  const p = { ...params };
  let t = 0;

  const focus = {
    x: w * (printMode ? 0.53 : compact ? (portrait ? 0.5 : 0.58) : portrait ? 0.53 : 0.67) + randRange(rng, -0.035, 0.035) * w,
    y: h * (printMode ? 0.47 : compact ? (portrait ? 0.34 : 0.44) : portrait ? 0.35 : 0.46) + randRange(rng, -0.035, 0.035) * h,
  };
  const swirl = rng() < 0.5 ? 1 : -1;
  const swirlScale = Math.min(w, h) * (portrait ? 0.72 : 0.7);
  const baseAngle = -0.34 + randRange(rng, -0.3, 0.3);
  const baseX = Math.cos(baseAngle);
  const baseY = Math.sin(baseAngle);
  const phases = [randRange(rng, 0, TAU), randRange(rng, 0, TAU), randRange(rng, 0, TAU), randRange(rng, 0, TAU)];

  // Maximum populations are created once; density simply reveals or hides them,
  // so moving the slider never restarts the composition.
  const baseStrands = compact ? 26 : Math.round((portrait ? 58 : 88) * clamp(areaScale, 0.8, 1.45));
  const baseSparkles = compact ? 90 : Math.round((portrait ? 160 : 280) * clamp(areaScale, 0.75, 1.45));
  const maxStrands = Math.ceil(baseStrands * 1.6);
  const maxSparkles = Math.ceil(baseSparkles * 1.6);
  const fadeBase = lerp(0.24, 0.055, clamp(p.trail / 100));
  let fadeAlpha = fadeBase;
  let speedMul = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);

  const pointer = { x: -9999, y: -9999, px: -9999, py: -9999, vx: 0, vy: 0, active: false, lastT: 0, speed: 0 };
  let pressing = false;
  let pressAmt = 0;
  let pressT = 0;

  const strands = [];
  const sparkles = [];
  const pulses = [];
  const flashes = [];

  function focusSpawn() {
    if (rng() < 0.72) {
      const ang = randRange(rng, 0, TAU);
      const rad = randRange(rng, 0.04, 0.33) * Math.min(w, h) * (portrait ? 1.15 : 1);
      return [clamp(focus.x + Math.cos(ang) * rad, 20, w - 20), clamp(focus.y + Math.sin(ang) * rad * 0.85, 20, h - 20)];
    }
    const ang = randRange(rng, 0, TAU);
    const rad = randRange(rng, 0.32, 0.8) * Math.min(w, h);
    return [clamp(focus.x + Math.cos(ang) * rad * 1.25, 20, w - 20), clamp(focus.y + Math.sin(ang) * rad * 0.95, 20, h - 20)];
  }

  function fieldAt(x, y, time, out) {
    const nx = x / w;
    const ny = y / h;
    let vx = baseX;
    let vy = baseY;

    // A slow, large-scale meander gives the strands their S-curves.
    vx += Math.sin(ny * 5.1 + time * 0.32 + phases[0]) * 0.5 + Math.cos((nx + ny) * 4.2 - time * 0.22 + phases[1]) * 0.32;
    vy += Math.cos(nx * 4.7 - time * 0.27 + phases[2]) * 0.5 + Math.sin((nx - ny) * 4.4 + time * 0.2 + phases[3]) * 0.32;

    // Main vortex: the "light well" the silk gathers around.
    const dx = x - focus.x;
    const dy = y - focus.y;
    const r = Math.hypot(dx, dy) + 1;
    const sw = Math.exp(-r / swirlScale);
    const tang = swirl * 3.1 * sw;
    vx += (-dy / r) * tang + (dx / r) * 0.52 * sw;
    vy += (dx / r) * tang + (dy / r) * 0.52 * sw;

    // Counter-rotating shadow vortex near the lower-left corner.
    const dx2 = x - w * 0.06;
    const dy2 = y - h * 1.06;
    const r2 = Math.hypot(dx2, dy2) + 1;
    const sw2 = -swirl * 1.35 * Math.exp(-r2 / (Math.max(w, h) * 0.52));
    vx += (-dy2 / r2) * sw2;
    vy += (dx2 / r2) * sw2;

    // Pointer: a travelling vortex that slightly pulls strands toward the cursor.
    if (pointer.active) {
      const pdx = x - pointer.x;
      const pdy = y - pointer.y;
      const pr = Math.hypot(pdx, pdy) + 1;
      const reach = Math.min(w, h) * 0.48 + 60;
      const pf = Math.exp(-pr / reach) * (0.9 + Math.min(2, pointer.speed * 0.002)) * (1 + pressAmt * 1.1);
      if (pf > 0.004) {
        const ps = swirl * (2.5 + pressAmt * 1.4) * pf;
        const pull = 0.62 + pressAmt * 2.9;
        vx += (-pdy / pr) * ps - (pdx / pr) * pull * pf + pointer.vx * 0.008 * pf;
        vy += (pdx / pr) * ps - (pdy / pr) * pull * pf + pointer.vy * 0.008 * pf;
      }
    }

    const len = Math.hypot(vx, vy) || 1;
    out.x = vx / len;
    out.y = vy / len;
  }

  const tmp = { x: 0, y: 0 };

  function initStrand(s, headX, headY) {
    const len = s.len;
    const rest = s.rest;
    s.pts = s.pts || [];
    s.pts.length = len;
    let x = headX;
    let y = headY;
    s.pts[0] = { x, y };
    // Lay the body backwards along the local flow, with a little lateral bias
    // so it starts as a loose, natural curve rather than a straight rod.
    const bias = s.bend * rest;
    for (let i = 1; i < len; i++) {
      fieldAt(x, y, t, tmp);
      x -= tmp.x * rest + -tmp.y * bias;
      y -= tmp.y * rest + tmp.x * bias;
      s.pts[i] = { x, y };
    }
  }

  function createStrand(i) {
    const long = rng();
    const len = Math.round(lerp(30, 54, long));
    const colorT = rng() < 0.2 ? randRange(rng, 0.02, 0.2) : randRange(rng, 0.08, 0.86);
    const s = {
      len,
      rest: randRange(rng, 5.4, 8.6) * unit,
      speed: randRange(rng, 46, 84) * clamp(unit, 0.72, 1.1),
      width: randRange(rng, 0.75, 2.15) * clamp(unit, 0.8, 1.12),
      alpha: randRange(rng, 0.13, 0.27),
      haloAlpha: randRange(rng, 0.022, 0.045),
      colorT,
      bend: randRange(rng, -0.11, 0.11),
      bright: rng() < 0.42,
      age: 0,
      maxAge: randRange(rng, 11, 21),
      pts: [],
    };
    const [sx, sy] = focusSpawn();
    initStrand(s, sx, sy);
    return s;
  }

  for (let i = 0; i < maxStrands; i++) strands.push(createStrand(i));

  function createSparkle() {
    return {
      x: randRange(rng, 0, w),
      y: randRange(rng, 0, h),
      colorT: randRange(rng, 0.05, 0.9),
      size: randRange(rng, 0.8, 2.5) * clamp(unit, 0.8, 1.15),
      speed: randRange(rng, 48, 96),
      alpha: randRange(rng, 0.32, 0.78),
      phase: randRange(rng, 0, TAU),
      glow: rng() < 0.1,
      life: 0,
      maxLife: randRange(rng, 4, 11),
    };
  }
  for (let i = 0; i < maxSparkles; i++) sparkles.push(createSparkle());

  function respawnStrand(s) {
    const [x, y] = focusSpawn();
    s.age = 0;
    s.maxAge = randRange(rng, 11, 21);
    s.colorT = rng() < 0.2 ? randRange(rng, 0.02, 0.2) : randRange(rng, 0.08, 0.86);
    s.bright = rng() < 0.42;
    s.bend = randRange(rng, -0.11, 0.11);
    initStrand(s, x, y);
  }

  function respawnSparkle(sp) {
    sp.x = randRange(rng, 0, w);
    sp.y = randRange(rng, 0, h);
    sp.life = 0;
    sp.maxLife = randRange(rng, 4, 11);
    sp.colorT = randRange(rng, 0.05, 0.9);
    sp.alpha = randRange(rng, 0.32, 0.78);
  }

  function updateStrands(dt) {
    for (let si = 0; si < strands.length; si++) {
      const s = strands[si];
      const pts = s.pts;
      const n = pts.length;
      s.age += dt;
      if (s.age > s.maxAge) respawnStrand(s);
      for (let i = 0; i < n; i++) {
        const pt = pts[i];
        fieldAt(pt.x, pt.y, t, tmp);
        const k = i === 0 ? 1 : lerp(0.78, 0.42, i / (n - 1));
        const sp = s.speed * speedMul * k;
        pt.x += tmp.x * sp * dt;
        pt.y += tmp.y * sp * dt;
      }
      // Follow-the-leader constraints: two passes keep the silk taut and smooth.
      for (let pass = 0; pass < 2; pass++) {
        const corr = pass === 0 ? 0.86 : 0.55;
        for (let i = 1; i < n; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          const d = Math.hypot(dx, dy) || 0.0001;
          const diff = ((d - s.rest) / d) * corr;
          b.x += dx * diff;
          b.y += dy * diff;
        }
      }
      const head = pts[0];
      if (head.x < -70 || head.x > w + 70 || head.y < -70 || head.y > h + 70) {
        respawnStrand(s);
      }
    }
  }

  function updateSparkles(dt) {
    for (let i = 0; i < sparkles.length; i++) {
      const sp = sparkles[i];
      sp.life += dt;
      if (sp.life > sp.maxLife) respawnSparkle(sp);
      fieldAt(sp.x, sp.y, t, tmp);
      const wob = Math.sin(t * 0.9 + sp.phase) * 0.28;
      const cos = Math.cos(wob);
      const sin = Math.sin(wob);
      const fx = tmp.x * cos - tmp.y * sin;
      const fy = tmp.x * sin + tmp.y * cos;
      sp.x += fx * sp.speed * speedMul * dt;
      sp.y += fy * sp.speed * speedMul * dt;
      if (sp.x < -20 || sp.x > w + 20 || sp.y < -20 || sp.y > h + 20) respawnSparkle(sp);
    }
  }

  function step(dt) {
    t += dt;
    pressAmt += ((pressing ? 1 : 0) - pressAmt) * (1 - Math.exp(-7 * dt));
    updateStrands(dt);
    updateSparkles(dt);
    for (let i = pulses.length - 1; i >= 0; i--) {
      pulses[i].age += dt;
      if (pulses[i].age >= pulses[i].life) pulses.splice(i, 1);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
    }
  }

  function draw(dt) {
    const trail = clamp(p.trail / 100);
    fadeAlpha = lerp(0.24, 0.055, trail * trail * (3 - 2 * trail));
    fadeCanvas(ctx, w, h, pal.bg, fadeAlpha);

    // The light well.
    const breath = 0.86 + Math.sin(t * 0.4) * 0.1;
    drawGlow(ctx, pal.soft(0.58, 256), focus.x + Math.min(w, h) * 0.05, focus.y - Math.min(w, h) * 0.03, Math.min(w, h) * (portrait ? 1.15 : 1.0) * breath, 0.028);
    drawGlow(ctx, pal.soft(0.13, 256), focus.x, focus.y, Math.min(w, h) * (portrait ? 0.92 : 0.78) * breath, 0.06);
    drawGlow(ctx, pal.sprite(0.1, 128), focus.x, focus.y, Math.min(w, h) * 0.27 * breath, 0.19);

    const densityFactor = clamp(p.density / 100, 0.3, 1.6);
    const activeStrands = Math.max(8, Math.round(baseStrands * clamp(densityFactor, 0.4, 1.6)));
    const activeSparkles = Math.max(30, Math.round(baseSparkles * clamp(densityFactor, 0.4, 1.6)));

    // Sparkles first, so bright ribbons pass in front of the dust.
    for (let i = 0; i < activeSparkles; i++) {
      const sp = sparkles[i];
      const tw = 0.65 + 0.35 * Math.sin(t * 1.7 + sp.phase);
      const a = sp.alpha * tw;
      if (sp.glow) {
        drawGlow(ctx, pal.sprite(sp.colorT, 64), sp.x, sp.y, sp.size * 16, a * 0.3);
      }
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(sp.colorT, Math.min(1, a));
      ctx.arc(sp.x, sp.y, sp.size, 0, TAU);
      ctx.fill();
    }

    // Ribbons: a soft halo pass, then a thin core with a hot, pale head.
    for (let si = 0; si < activeStrands; si++) {
      const s = strands[si];
      const pts = s.pts;
      const n = pts.length;
      const tail = pts[n - 1];
      const head = pts[0];

      // Halo.
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      for (let i = n - 2; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = pal.rgba(s.colorT + 0.04, s.haloAlpha);
      ctx.lineWidth = s.width * 5 + 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Core with a tail-to-head gradient.
      const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
      grad.addColorStop(0, pal.rgba(s.colorT + 0.16, 0));
      grad.addColorStop(0.36, pal.rgba(s.colorT + 0.1, s.alpha * 0.42));
      grad.addColorStop(0.8, pal.rgba(s.colorT, s.alpha * 0.9));
      grad.addColorStop(1, pal.rgba(lerp(s.colorT, 0.04, 0.58), s.alpha * 1.12));
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      for (let i = n - 2; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = grad;
      ctx.lineWidth = s.width;
      ctx.stroke();

      if (s.bright) {
        ctx.beginPath();
        ctx.moveTo(pts[Math.min(n - 1, 10)].x, pts[Math.min(n - 1, 10)].y);
        for (let i = Math.min(n - 1, 10) - 1; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.strokeStyle = pal.rgba(lerp(s.colorT, 0.02, 0.72), s.alpha * 0.62);
        ctx.lineWidth = Math.max(0.45, s.width * 0.42);
        ctx.stroke();
      }

      // Luminous head.
      if (s.bright) {
        drawGlow(ctx, pal.sprite(lerp(s.colorT, 0.08, 0.4), 64), head.x, head.y, s.width * 22 + 12, 0.08);
      }
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(lerp(s.colorT, 0.02, 0.6), Math.min(1, s.alpha * 2.3));
      ctx.arc(head.x, head.y, Math.max(0.6, s.width * 0.52), 0, TAU);
      ctx.fill();
    }

    // Exposure halo while the shutter is held.
    if (pointer.active && pressAmt > 0.01) {
      const hold = pressing ? clamp((performance.now() - pressT) / 1000, 0, 3.2) : 0;
      drawGlow(ctx, pal.sprite(0.1, 64), pointer.x, pointer.y, 72 + hold * 108 + pressAmt * 26, 0.1 * pressAmt + hold * 0.055);
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 25 + hold * 20, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.12, 0.18 * pressAmt);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 40 + hold * 30, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.5, 0.1 * pressAmt);
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Release rings.
    for (let i = 0; i < pulses.length; i++) {
      const pulse = pulses[i];
      const u = clamp(pulse.age / pulse.life);
      const r = easeOutCubic(u) * pulse.radius;
      const a = Math.pow(1 - u, 2.2) * 0.34;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, r, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.14, a);
      ctx.lineWidth = lerp(2.2, 0.6, u);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, r * 0.72, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.5, a * 0.42);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      const u = clamp(fl.age / fl.life);
      const a = Math.pow(1 - u, 2.4);
      drawGlow(ctx, pal.soft(0.1, 256), fl.x, fl.y, fl.size * (0.35 + u * 0.9), a * 0.35);
    }
  }

  // Warm-up: settle the ribbons into their flow before the first visible frame.
  // Fewer, larger simulation steps + a short drawn burst keep the synchronous
  // cost of switching to Silk low (~40–60 ms) while the cross-fade and the
  // first second of real frames finish developing the trails.
  const simSteps = printMode ? 22 : compact ? 20 : 30;
  const simDt = 1 / 24;
  const drawSteps = printMode ? 4 : compact ? 4 : 6;
  for (let i = 0; i < simSteps; i++) {
    t += simDt;
    updateStrands(simDt);
    updateSparkles(simDt);
  }
  fillOpaque(ctx, w, h, pal.bg);
  for (let i = 0; i < drawSteps; i++) {
    step(1 / 60);
    draw(1 / 60);
  }

  return {
    update(dt) {
      const d = clamp(dt, 0.001, 0.04);
      step(d);
      draw(d);
    },
    pointerMove(x, y, active = true) {
      const now = performance.now();
      if (pointer.lastT) {
        const elapsed = clamp((now - pointer.lastT) / 1000, 0.001, 0.08);
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
          pointer.vx = lerp(pointer.vx, dx / elapsed, 0.28);
          pointer.vy = lerp(pointer.vy, dy / elapsed, 0.28);
          pointer.speed = Math.hypot(pointer.vx, pointer.vy);
        }
      }
      pointer.x = x;
      pointer.y = y;
      pointer.active = active;
      pointer.lastT = now;
    },
    pointerLeave() {
      pressing = false;
      pointer.active = false;
      pointer.vx = 0;
      pointer.vy = 0;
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
      pointer.vx = 0;
      pointer.vy = 0;
    },
    pointerUp(x, y) {
      if (!pressing) return;
      pressing = false;
      const hold = clamp((performance.now() - pressT) / 1000, 0, 3.2);
      const power = 1 + Math.min(1.2, hold * 0.75);
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
      const radius = Math.max(w, h) * (0.36 + Math.min(0.14, hold * 0.08));
      pulses.push({ x, y, age: 0, life: 1.5, radius });
      pulses.push({ x, y, age: 0, life: 2.1, radius: radius * 0.62 });
      flashes.push({ x, y, age: 0, life: 0.55, size: Math.min(w, h) * (0.38 + Math.min(0.22, hold * 0.1)) });
      const reach = Math.min(w, h) * 0.42;
      for (let si = 0; si < strands.length; si++) {
        const pts = strands[si].pts;
        for (let i = 0; i < pts.length; i++) {
          const dx = pts[i].x - x;
          const dy = pts[i].y - y;
          const d = Math.hypot(dx, dy);
          if (d < reach) {
            const f = Math.pow(1 - d / reach, 2) * 24 * power * clamp(p.energy / 100, 0.4, 2);
            pts[i].x += (dx / (d + 1)) * f;
            pts[i].y += (dy / (d + 1)) * f;
          }
        }
      }
      for (let i = 0; i < sparkles.length; i++) {
        const sp = sparkles[i];
        const dx = sp.x - x;
        const dy = sp.y - y;
        const d = Math.hypot(dx, dy);
        if (d < reach) {
          const f = Math.pow(1 - d / reach, 2) * 60 * power;
          sp.x += (dx / (d + 1)) * f;
          sp.y += (dy / (d + 1)) * f;
        }
      }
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
    },
  };
}
