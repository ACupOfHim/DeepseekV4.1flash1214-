/* 04 — PRISM / 棱镜
 * A kaleidoscope built from a single seeded wedge, repeated 2n times. Faceted
 * petals, curved rays, broken rings and a star polygon all rotate around a light
 * core. The pointer tilts the instrument; holding opens the aperture and gathers
 * light; releasing shatters it into sparks.
 */

import { TAU, clamp, lerp, mulberry32, randRange, fadeCanvas, fillOpaque, drawGlow, easeOutCubic } from '../util.js';

export function createPrism(ctx, { width, height, seed, palette, params, compact = false, printMode = false }) {
  const w = width;
  const h = height;
  let pal = palette;
  const portrait = w < h * 0.86;
  const unit = clamp(Math.min(w, h) / 900, 0.62, 1.55);
  const rng = mulberry32(seed ^ 0x9a17);
  const p = { ...params };
  let t = 0;

  const focus = {
    x: w * (printMode ? 0.53 : compact ? (portrait ? 0.5 : 0.58) : portrait ? 0.52 : 0.65) + randRange(rng, -0.025, 0.025) * w,
    y: h * (printMode ? 0.49 : compact ? (portrait ? 0.36 : 0.46) : portrait ? 0.4 : 0.47) + randRange(rng, -0.025, 0.025) * h,
  };
  const R = printMode ? Math.min(w * 0.4, h * 0.5) : Math.min(w * (portrait ? 0.47 : 0.41), h * (portrait ? 0.46 : 0.48));
  const n = [8, 10, 10, 8, 12][Math.floor(rng() * 5)];
  const halfStep = Math.PI / n;
  const symStep = halfStep * 2;
  const dir = rng() < 0.5 ? 1 : -1;
  const starM = n === 12 ? 5 : n === 10 ? 3 : 3;
  const starM2 = n === 12 ? 4 : 2;
  const seedHue = randRange(rng, -0.06, 0.08);

  const pointer = { x: -9999, y: -9999, px: -9999, py: -9999, active: false, speed: 0, lastT: 0, pressing: false, pressT: 0 };
  const pulses = [];
  const flashes = [];
  const sparks = [];

  let rot = randRange(rng, 0, TAU);
  let rotSpeed = randRange(rng, 0.14, 0.24);
  let rotKick = 0;
  let pressing = 0;
  let release = 0;
  let pointerRot = 0;
  let pointerScale = 0;
  let pointerGlow = 0;
  let energyF = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);
  let fadeAlpha = getFade();

  function getFade() {
    const tr = clamp(p.trail / 100);
    return lerp(0.34, 0.08, tr * tr * (3 - 2 * tr));
  }

  const P = (r, theta) => [Math.cos(theta) * r * R, Math.sin(theta) * r * R];

  // ── Seeded wedge grammar ──────────────────────────────────────────────────
  const petals = [];
  const innerPetals = [];
  const rays = [];
  const arcs = [];
  const chords = [];
  const nodes = [];

  const petalCount = 2 + (rng() < 0.55 ? 1 : 0);
  for (let i = 0; i < petalCount; i++) {
    const theta = halfStep * randRange(rng, 0.24, 0.76);
    const halfW = halfStep * randRange(rng, 0.44, 0.8);
    petals.push({
      theta,
      halfW,
      inner: randRange(rng, 0.17, 0.28),
      outer: randRange(rng, 0.64, 0.95),
      tipTheta: clamp(theta + randRange(rng, -0.32, 0.32) * halfW, 0.04 * halfStep, 0.96 * halfStep),
      bulge: randRange(rng, 0.68, 1.0),
      colorT: clamp(seedHue + randRange(rng, 0.14, 0.64), 0.04, 0.9),
      freq: randRange(rng, 0.35, 0.8),
      phase: randRange(rng, 0, TAU),
      wob: randRange(rng, 0.02, 0.06),
      alpha: randRange(rng, 0.1, 0.2),
      fill: randRange(rng, 0.018, 0.042),
      width: randRange(rng, 1.0, 1.7) * clamp(unit, 0.8, 1.1),
      glow: true,
    });
  }

  const innerCount = 2 + (rng() < 0.45 ? 1 : 0);
  for (let i = 0; i < innerCount; i++) {
    const theta = halfStep * randRange(rng, 0.2, 0.8);
    const halfW = halfStep * randRange(rng, 0.22, 0.46);
    innerPetals.push({
      theta,
      halfW,
      inner: randRange(rng, 0.035, 0.085),
      outer: randRange(rng, 0.2, 0.34),
      tipTheta: clamp(theta + randRange(rng, -0.25, 0.25) * halfW, 0.05 * halfStep, 0.95 * halfStep),
      bulge: randRange(rng, 0.6, 0.95),
      colorT: clamp(seedHue + randRange(rng, 0.06, 0.26), 0.02, 0.42),
      freq: randRange(rng, 0.5, 1.0),
      phase: randRange(rng, 0, TAU),
      wob: randRange(rng, 0.025, 0.07),
      alpha: randRange(rng, 0.08, 0.15),
      fill: randRange(rng, 0.012, 0.026),
      width: randRange(rng, 0.9, 1.5) * clamp(unit, 0.8, 1.1),
      glow: rng() < 0.6,
    });
  }

  const rayCount = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < rayCount; i++) {
    const theta = halfStep * clamp((i + 0.5 + randRange(rng, -0.32, 0.32)) / rayCount, 0.03, 0.97);
    rays.push({
      theta,
      inner: randRange(rng, 0.3, 0.42),
      outer: randRange(rng, 0.8, 1.04),
      bend: randRange(rng, -0.16, 0.16) * halfStep,
      colorT: clamp(seedHue + randRange(rng, 0.42, 0.84), 0.15, 0.98),
      freq: randRange(rng, 0.3, 0.7),
      phase: randRange(rng, 0, TAU),
      wob: randRange(rng, 0.02, 0.055),
      alpha: randRange(rng, 0.05, 0.1),
      width: randRange(rng, 0.75, 1.5) * clamp(unit, 0.8, 1.1),
      glow: rng() < 0.3,
      hot: rng() < 0.35,
    });
  }

  const arcDefs = [
    { r: 0.34, full: true, dash: null },
    { r: 0.48, full: false, dash: [1.5, 5] },
    { r: 0.62, full: true, dash: null },
    { r: 0.78, full: false, dash: null },
    { r: 0.93, full: true, dash: null },
  ];
  for (let i = 0; i < arcDefs.length; i++) {
    const def = arcDefs[i];
    const jitter = randRange(rng, -0.025, 0.025);
    let start = 0;
    let end = halfStep;
    if (!def.full) {
      start = halfStep * randRange(rng, 0.02, 0.32);
      end = halfStep * randRange(rng, 0.62, 0.98);
    }
    arcs.push({
      r: clamp(def.r + jitter, 0.25, 1.02),
      start,
      end,
      dash: def.dash,
      colorT: clamp(seedHue + 0.22 + def.r * 0.62 + randRange(rng, -0.08, 0.08), 0.1, 0.96),
      alpha: randRange(rng, 0.06, 0.11),
      width: randRange(rng, 0.85, 1.55) * clamp(unit, 0.8, 1.1),
      freq: randRange(rng, 0.3, 0.7),
      phase: randRange(rng, 0, TAU),
      wob: randRange(rng, 0.012, 0.04),
      glow: i === 2 || i === 4,
    });
  }

  for (let i = 0; i < 3; i++) {
    const a0 = halfStep * randRange(rng, 0.0, 0.22);
    const a1 = halfStep * randRange(rng, 0.7, 1.0);
    chords.push({
      r0: randRange(rng, 0.22, 0.5),
      r1: randRange(rng, 0.72, 1.04),
      a0,
      a1,
      colorT: clamp(seedHue + randRange(rng, 0.32, 0.78), 0.12, 0.95),
      alpha: randRange(rng, 0.035, 0.075),
      width: randRange(rng, 0.7, 1.1) * clamp(unit, 0.8, 1.1),
      sway: randRange(rng, 0.02, 0.06),
      phase: randRange(rng, 0, TAU),
    });
  }

  // Luminous nodes along petal tips and rays.
  petals.forEach((pt) => {
    nodes.push({ r: pt.outer, theta: pt.tipTheta, colorT: clamp(pt.colorT - 0.08, 0.02, 0.98), size: 1.2, phase: pt.phase, kind: 'tip' });
  });
  rays.slice(0, 2).forEach((ray) => {
    nodes.push({ r: ray.outer * 0.97, theta: ray.theta + ray.bend * 0.4, colorT: clamp(ray.colorT - 0.1, 0.02, 0.98), size: 0.9, phase: ray.phase, kind: 'ray' });
  });
  for (let i = 0; i < 3; i++) {
    nodes.push({
      r: randRange(rng, 0.2, 0.55),
      theta: halfStep * randRange(rng, 0.12, 0.88),
      colorT: clamp(seedHue + randRange(rng, 0.15, 0.7), 0.04, 0.95),
      size: 0.7,
      phase: randRange(rng, 0, TAU),
      kind: 'dust',
    });
  }

  function cleanShapePath(shape, open, time) {
    const theta = shape.theta;
    const halfW = shape.halfW * open * (1 + Math.sin(time * shape.freq + shape.phase) * 0.06);
    const inner = shape.inner;
    const outer = shape.outer * (1 + Math.sin(time * shape.freq * 0.8 + shape.phase) * shape.wob);
    const tipTheta = shape.tipTheta;
    const pInL = P(inner, clamp(theta - halfW, 0, halfStep));
    const pInR = P(inner, clamp(theta + halfW, 0, halfStep));
    const pTip = P(outer, clamp(tipTheta, 0, halfStep));
    const pCL = P(inner + (outer - inner) * 0.56, clamp(theta - halfW * shape.bulge * 1.05, 0, halfStep));
    const pCR = P(inner + (outer - inner) * 0.56, clamp(theta + halfW * shape.bulge * 1.05, 0, halfStep));
    const path = new Path2D();
    path.moveTo(pInL[0], pInL[1]);
    path.quadraticCurveTo(pCL[0], pCL[1], pTip[0], pTip[1]);
    path.quadraticCurveTo(pCR[0], pCR[1], pInR[0], pInR[1]);
    path.closePath();
    const vein = new Path2D();
    const v0 = P(inner * 0.85, theta);
    const vc = P(inner + (outer - inner) * 0.55, tipTheta);
    const v1 = P(outer * 0.94, tipTheta);
    vein.moveTo(v0[0], v0[1]);
    vein.quadraticCurveTo(vc[0], vc[1], v1[0], v1[1]);
    return { path, vein };
  }

  // ── Frame construction ────────────────────────────────────────────────────
  let boost = 1;
  let openAmt = 1;
  let scaleAmt = 1;

  function draw() {
    fadeAlpha = getFade();
    fadeCanvas(ctx, w, h, pal.bg, fadeAlpha);

    const breath = 0.92 + 0.08 * Math.sin(t * 0.55);
    boost = 1 + pressing * 0.5 + release * 0.72;
    openAmt = 1 + pressing * 0.14 + release * 0.05;
    scaleAmt = (1 + pointerScale + pressing * 0.07 + release * 0.035) * breath;

    // Core light, behind the geometry.
    drawGlow(ctx, pal.sprite(0.16, 128), focus.x, focus.y, R * 0.64 * breath, 0.009 * boost);
    drawGlow(ctx, pal.sprite(0.04, 128), focus.x, focus.y, R * 0.24 * breath, 0.024 * boost);
    drawGlow(ctx, pal.sprite(0.02, 64), focus.x, focus.y, R * 0.1 * breath, 0.055 * boost);

    // Star polygon & outer circles, built globally.
    ctx.save();
    ctx.translate(focus.x, focus.y);
    ctx.rotate(rot + pointerRot);
    const starR = R * 0.82 * (1 + Math.sin(t * 0.4) * 0.015) * scaleAmt;
    for (let pass = 0; pass < 2; pass++) {
      const m = pass === 0 ? starM : starM2;
      const rr = pass === 0 ? starR : starR * 0.66;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = ((i * m) % n) * (TAU / n);
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = pal.rgba(pass === 0 ? 0.32 : 0.62, (pass === 0 ? 0.065 : 0.038) * boost);
      ctx.lineWidth = pass === 0 ? 1.1 : 0.8;
      ctx.stroke();
      if (pass === 0) {
        ctx.strokeStyle = pal.rgba(0.4, 0.012 * boost);
        ctx.lineWidth = 6;
        ctx.stroke();
      }
    }
    // Outer circle.
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.04 * scaleAmt, 0, TAU);
    ctx.strokeStyle = pal.rgba(0.55, 0.045 * boost);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Star vertices glow softly.
    for (let i = 0; i < n; i++) {
      const a = (i * (TAU / n));
      const x = Math.cos(a) * starR;
      const y = Math.sin(a) * starR;
      const tw = 0.7 + 0.3 * Math.sin(t * 1.4 + i * 1.7);
      drawGlow(ctx, pal.sprite(0.18, 64), x, y, 13 * clamp(unit, 0.8, 1.1) * (0.9 + 0.3 * tw), 0.026 * tw * boost);
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(0.1, 0.28 * tw * boost);
      ctx.arc(x, y, 1.35 * clamp(unit, 0.85, 1.1), 0, TAU);
      ctx.fill();
    }
    // Inner n-gon, a quiet geometric anchor.
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = i * (TAU / n) + TAU / (2 * n);
      const x = Math.cos(a) * R * 0.24 * scaleAmt;
      const y = Math.sin(a) * R * 0.24 * scaleAmt;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = pal.rgba(0.12, 0.07 * boost);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    // The wedge, repeated and mirrored around the core.
    for (let copy = 0; copy < n; copy++) {
      for (let mirror = 0; mirror < 2; mirror++) {
        ctx.save();
        ctx.translate(focus.x, focus.y);
        ctx.rotate(rot + pointerRot + copy * symStep);
        if (mirror) ctx.scale(1, -1);
        ctx.scale(scaleAmt, scaleAmt);

        // Chords: faint structural facets.
        for (let c = 0; c < chords.length; c++) {
          const ch = chords[c];
          const a0 = ch.a0 + Math.sin(t * 0.3 + ch.phase) * 0.03;
          const a1 = ch.a1 + Math.sin(t * 0.27 + ch.phase * 1.4) * 0.03;
          const A = P(ch.r0, a0);
          const B = P(ch.r1, a1);
          ctx.beginPath();
          ctx.moveTo(A[0], A[1]);
          ctx.lineTo(B[0], B[1]);
          ctx.strokeStyle = pal.rgba(ch.colorT, ch.alpha * boost);
          ctx.lineWidth = ch.width;
          ctx.stroke();
        }

        // Arcs: broken concentric rings.
        for (let a = 0; a < arcs.length; a++) {
          const arc = arcs[a];
          const rr = arc.r * (1 + Math.sin(t * arc.freq + arc.phase) * arc.wob) * R;
          ctx.beginPath();
          ctx.arc(0, 0, rr, arc.start, arc.end);
          if (arc.glow) {
            ctx.strokeStyle = pal.rgba(arc.colorT, 0.008 * boost);
            ctx.lineWidth = arc.width * 5.5;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, rr, arc.start, arc.end);
          }
          ctx.setLineDash(arc.dash || []);
          ctx.strokeStyle = pal.rgba(arc.colorT, arc.alpha * boost);
          ctx.lineWidth = arc.width;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Petals: translucent glass shards with a bright edge and vein.
        for (let i = 0; i < petals.length; i++) {
          const pt = petals[i];
          const { path, vein } = cleanShapePath(pt, openAmt, t);
          ctx.fillStyle = pal.rgba(pt.colorT, pt.fill * boost);
          ctx.fill(path);
          if (pt.glow) {
            ctx.strokeStyle = pal.rgba(pt.colorT, 0.008 * boost);
            ctx.lineWidth = pt.width * 5;
            ctx.stroke(path);
          }
          ctx.strokeStyle = pal.rgba(pt.colorT, pt.alpha * boost);
          ctx.lineWidth = pt.width * (1 + pressing * 0.16);
          ctx.stroke(path);
          ctx.strokeStyle = pal.rgba(clamp(pt.colorT - 0.08, 0.02, 0.98), pt.alpha * 0.72 * boost);
          ctx.lineWidth = Math.max(0.55, pt.width * 0.45);
          ctx.stroke(vein);
        }

        // Inner petals: hotter, closer to white.
        for (let i = 0; i < innerPetals.length; i++) {
          const pt = innerPetals[i];
          const { path, vein } = cleanShapePath(pt, openAmt, t);
          ctx.fillStyle = pal.rgba(pt.colorT, pt.fill * boost);
          ctx.fill(path);
          if (pt.glow) {
            ctx.strokeStyle = pal.rgba(0.06, 0.011 * boost);
            ctx.lineWidth = pt.width * 5;
            ctx.stroke(path);
          }
          ctx.strokeStyle = pal.rgba(pt.colorT, pt.alpha * boost);
          ctx.lineWidth = pt.width * (1 + pressing * 0.18);
          ctx.stroke(path);
          ctx.strokeStyle = pal.rgba(0.04, pt.alpha * 0.6 * boost);
          ctx.lineWidth = Math.max(0.5, pt.width * 0.42);
          ctx.stroke(vein);
        }

        // Rays: fine beams bridging core and rim.
        for (let i = 0; i < rays.length; i++) {
          const ray = rays[i];
          const outer = ray.outer * (1 + Math.sin(t * ray.freq + ray.phase) * ray.wob) * (1 + pressing * 0.06);
          const A = P(ray.inner, ray.theta);
          const Mid = P((ray.inner + outer) * 0.54, ray.theta + ray.bend);
          const B = P(outer, ray.theta + ray.bend * 0.45);
          ctx.beginPath();
          ctx.moveTo(A[0], A[1]);
          ctx.quadraticCurveTo(Mid[0], Mid[1], B[0], B[1]);
          if (ray.glow) {
            ctx.strokeStyle = pal.rgba(ray.colorT, 0.008 * boost);
            ctx.lineWidth = ray.width * 5.5;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(A[0], A[1]);
            ctx.quadraticCurveTo(Mid[0], Mid[1], B[0], B[1]);
          }
          ctx.strokeStyle = pal.rgba(ray.colorT, ray.alpha * boost);
          ctx.lineWidth = ray.width * (1 + pressing * 0.2);
          ctx.stroke();
          if (ray.hot) {
            ctx.strokeStyle = pal.rgba(0.04, ray.alpha * 0.55 * boost);
            ctx.lineWidth = Math.max(0.5, ray.width * 0.35);
            ctx.stroke();
          }
        }

        // Nodes: glints sitting on tips and dust.
        for (let i = 0; i < nodes.length; i++) {
          const nd = nodes[i];
          const rr = nd.r * (1 + Math.sin(t * 0.6 + nd.phase) * 0.03) * R;
          const x = Math.cos(nd.theta) * rr;
          const y = Math.sin(nd.theta) * rr;
          const tw = 0.62 + 0.38 * Math.sin(t * 1.6 + nd.phase);
          const gs = (11 + nd.size * 10) * (0.85 + 0.3 * tw) * clamp(unit, 0.85, 1.1);
          drawGlow(ctx, pal.sprite(clamp(nd.colorT - 0.06, 0.02, 0.98), 64), x, y, gs, 0.024 * tw * boost);
          if (nd.kind !== 'dust') {
            ctx.beginPath();
            ctx.fillStyle = pal.rgba(0.06, 0.28 * tw * boost);
            ctx.arc(x, y, 1.15 + nd.size * 0.55, 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // A final jewel of light at the heart (drawn over the facets so the centre
    // never reads as a hole).
    drawGlow(ctx, pal.sprite(0.05, 64), focus.x, focus.y, R * 0.17 * breath, 0.13 * boost);
    drawGlow(ctx, pal.sprite(0.02, 64), focus.x, focus.y, R * 0.07 * breath, 0.2 * boost);

    // Exposure glow at the pointer.
    if (pointer.active) {
      const pGlow = 0.045 + pressing * 0.12;
      drawGlow(ctx, pal.sprite(0.12, 64), pointer.x, pointer.y, 46 + pressing * 60, pGlow);
    }

    // Release rings.
    for (let i = 0; i < pulses.length; i++) {
      const pulse = pulses[i];
      const u = clamp(pulse.age / pulse.life);
      const r = easeOutCubic(u) * pulse.radius;
      const a = Math.pow(1 - u, 2.1) * 0.2;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, r, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.16, a);
      ctx.lineWidth = lerp(2.4, 0.6, u);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, r * 0.68, 0, TAU);
      ctx.strokeStyle = pal.rgba(0.6, a * 0.42);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Sparks.
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      const u = clamp(sp.age / sp.life);
      const a = Math.pow(1 - u, 1.8);
      drawGlow(ctx, pal.sprite(sp.colorT, 64), sp.x, sp.y, sp.size * 10, 0.12 * a);
      ctx.beginPath();
      ctx.fillStyle = pal.rgba(sp.colorT, 0.8 * a);
      ctx.arc(sp.x, sp.y, sp.size, 0, TAU);
      ctx.fill();
    }

    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      const u = clamp(fl.age / fl.life);
      const a = Math.pow(1 - u, 2.2);
      drawGlow(ctx, pal.soft(0.12, 256), fl.x, fl.y, fl.size * (0.4 + u * 0.9), a * 0.16);
    }
  }

  // ── Simulation ────────────────────────────────────────────────────────────
  function step(dt) {
    t += dt;
    const pressTarget = pointer.pressing ? 1 : 0;
    pressing += (pressTarget - pressing) * (1 - Math.exp(-6 * dt));
    release *= Math.exp(-3.1 * dt);
    rotKick *= Math.exp(-2.2 * dt);

    const speed = rotSpeed * dir * energyF * (1 + pressing * 0.85 + release * 1.2);
    rot += (speed + rotKick) * dt;

    let targetPointerRot = 0;
    let targetPointerScale = 0;
    if (pointer.active) {
      const dx = pointer.x - focus.x;
      const dy = pointer.y - focus.y;
      const dist = Math.hypot(dx, dy);
      targetPointerRot = Math.atan2(dy, dx) * 0.13;
      targetPointerScale = clamp(dist / R - 0.62, -0.55, 0.75) * 0.1;
    }
    pointerRot += (targetPointerRot - pointerRot) * (1 - Math.exp(-3.4 * dt));
    pointerScale += (targetPointerScale - pointerScale) * (1 - Math.exp(-3.4 * dt));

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
      if (sp.age >= sp.life) {
        sparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= Math.exp(-2.0 * dt);
      sp.vy *= Math.exp(-2.0 * dt);
    }
  }

  function pointerMove(x, y, active = true) {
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
  }

  function pointerDown(x, y) {
    pointer.x = x;
    pointer.y = y;
    pointer.px = x;
    pointer.py = y;
    pointer.active = true;
    pointer.pressing = true;
    pointer.pressT = performance.now();
    pointerGlow = 0;
    flashes.push({ x, y, age: 0, life: 0.55, size: Math.min(w, h) * 0.26 });
  }

  function pointerUp(x, y) {
    if (!pointer.pressing) return;
    pointer.pressing = false;
    const now = performance.now();
    const hold = clamp((now - pointer.pressT) / 1000, 0, 3.2);
    pointer.x = x;
    pointer.y = y;
    const power = 0.7 + Math.min(0.8, hold * 0.45);
    release = Math.max(release, power);
    rotKick += dir * (0.2 + hold * 0.22);
    pulses.push({ x, y, age: 0, life: 1.5, radius: Math.max(w, h) * 0.45 * (0.75 + power * 0.35) });
      pulses.push({ x: focus.x, y: focus.y, age: 0, life: 1.7, radius: R * 1.7 * (0.8 + power * 0.3) });
    flashes.push({ x, y, age: 0, life: 0.8, size: Math.min(w, h) * 0.5 });
    const count = 26 + Math.floor(hold * 16);
    for (let i = 0; i < count; i++) {
      const a = randRange(rng, 0, TAU);
      const v = randRange(rng, 70, 380);
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: 0,
        life: randRange(rng, 0.6, 1.6),
        size: randRange(rng, 0.8, 2.2) * clamp(unit, 0.8, 1.1),
        colorT: randRange(rng, 0.05, 0.9),
      });
    }
  }

  function pointerLeave() {
    pointer.pressing = false;
    pointer.active = false;
    pointer.speed = 0;
  }

  // First light.
  fillOpaque(ctx, w, h, pal.bg);
  const warm = printMode ? 8 : compact ? 10 : 16;
  for (let i = 0; i < warm; i++) {
    step(1 / 60);
    draw();
  }

  return {
    info: { n, rayCount, petalCount },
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
      Object.assign(p, next);
      energyF = 0.55 + 0.45 * clamp(p.energy / 100, 0.3, 2.2);
      rotSpeed = 0.17 * (0.7 + 0.6 * clamp(p.energy / 100, 0.3, 2.2));
      fadeAlpha = getFade();
    },
  };
}
