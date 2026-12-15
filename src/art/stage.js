/* Main stage controller: DPR-aware canvas, rAF lifecycle, mode cross-fades,
 * pointer routing and a light-touch adaptive quality guard. */

import { createEngine, createPalette } from './index.js';

const ease = 'cubic-bezier(.16,1,.3,1)';

export class Stage {
  constructor({ canvas, ghost, initial, onPalette, onFps }) {
    this.canvas = canvas;
    this.ghost = ghost;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.gctx = ghost.getContext('2d');
    this.onPalette = onPalette || (() => {});
    this.onFps = onFps || (() => {});
    this.state = { ...initial };
    this.palette = createPalette(initial.palette);
    this.mode = initial.mode;
    this.seed = initial.seed;
    this.params = { ...initial.params };
    this.active = false;
    this.paused = Boolean(initial.paused);
    this.reduced = Boolean(initial.reduced);
    this.raf = 0;
    this.last = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.dpr = Math.max(1, this.dpr);
    this.w = 0;
    this.h = 0;
    this.engine = null;
    this._qualityDrops = 0;
    this._frameTimes = [];
    this._lastFpsReport = 0;
    this._loop = this._loop.bind(this);
    this._onResize = this._onResize.bind(this);
    this._resizeTimer = 0;
    this._hidden = document.hidden;
    window.addEventListener('resize', this._onResize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      this._hidden = document.hidden;
      this._syncLoop();
    });
    window.addEventListener('blur', () => {
      this.engine?.pointerLeave?.();
    });
    this._initCanvas();
    this.setActive(true);
  }

  _initCanvas() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    const cw = Math.round(this.w * this.dpr);
    const ch = Math.round(this.h * this.dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.ghost.width = cw;
      this.ghost.height = ch;
    }
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    this._createEngine();
  }

  _createEngine() {
    this.engine = createEngine(this.mode, this.ctx, {
      width: this.w,
      height: this.h,
      seed: this.seed,
      palette: this.palette,
      params: { ...this.params },
      compact: false,
    });
    this._emitPalette();
  }

  _emitPalette() {
    const p = this.palette;
    this.onPalette({
      id: p.id,
      glow: p.glow,
      colors: p.colors,
      bg: p.bg,
    });
  }

  _onResize() {
    window.clearTimeout(this._resizeTimer);
    this._resizeTimer = window.setTimeout(() => {
      if (window.innerWidth === this.w && window.innerHeight === this.h) return;
      this._initCanvas();
      if (this.paused || !this.active) this._drawOnce();
      this._frameTimes = [];
    }, 160);
  }

  _snapshot(duration = 620) {
    if (!this.canvas.width) return;
    if (this.reduced) return;
    try {
      this.gctx.setTransform(1, 0, 0, 1, 0, 0);
      this.gctx.globalCompositeOperation = 'source-over';
      this.gctx.globalAlpha = 1;
      this.gctx.clearRect(0, 0, this.ghost.width, this.ghost.height);
      this.gctx.drawImage(this.canvas, 0, 0);
      this.ghost.style.transition = 'none';
      this.ghost.style.opacity = '1';
      void this.ghost.offsetWidth;
      requestAnimationFrame(() => {
        this.ghost.style.transition = `opacity ${duration}ms ${ease}`;
        this.ghost.style.opacity = '0';
      });
    } catch {
      /* a snapshot is a nicety, never a requirement */
    }
  }

  setMode(mode) {
    if (!mode || mode === this.mode) return;
    this._snapshot(660);
    this.mode = mode;
    this._createEngine();
    if (this.paused) this._drawOnce();
  }

  setSeed(seed) {
    if (!Number.isFinite(seed) || seed === this.seed) return;
    this._snapshot(520);
    this.seed = seed;
    this._createEngine();
    if (this.paused) this._drawOnce();
  }

  setPalette(paletteId) {
    if (paletteId === this.palette.id) return;
    this.palette = createPalette(paletteId);
    this.engine?.setPalette?.(this.palette);
    this._emitPalette();
    if (this.paused || !this.active) this._drawOnce();
  }

  setParams(params) {
    this.params = { ...params };
    this.engine?.setParams?.(this.params);
    if (this.paused || !this.active) this._drawOnce();
  }

  setActive(active) {
    this.active = Boolean(active);
    this._syncLoop();
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) {
      this._syncLoop();
    } else {
      this.last = performance.now();
      this._syncLoop();
    }
  }

  _canInteract() {
    return this.active && !this.paused && !this._hidden;
  }

  pointerMove(x, y, overArt = true) {
    if (!this.engine) return;
    this.engine.pointerMove?.(x, y, overArt && this._canInteract());
  }

  pointerDown(x, y) {
    if (!this.engine || !this._canInteract()) return;
    if (this.engine.pointerDown) this.engine.pointerDown(x, y);
    else this.engine.tap?.(x, y);
    this._syncLoop();
  }

  pointerUp(x, y) {
    if (!this.engine) return;
    if (this.engine.pointerUp) this.engine.pointerUp(x, y);
  }

  pointerLeave() {
    this.engine?.pointerLeave?.();
  }

  _syncLoop() {
    const should = this.active && !this.paused && !this._hidden;
    if (should && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this._loop);
    } else if (!should && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  _loop(now) {
    this.raf = 0;
    if (!this.active || this.paused || this._hidden) return;
    const dt = Math.min(0.04, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.engine.update(dt);
    this._track(now, dt);
    if (this.active && !this.paused && !this._hidden) {
      this.raf = requestAnimationFrame(this._loop);
    }
  }

  _track(now, dt) {
    this._frameTimes.push(dt);
    if (this._frameTimes.length > 150) this._frameTimes.shift();
    if (now - this._lastFpsReport > 900) {
      this._lastFpsReport = now;
      const recent = this._frameTimes.slice(-45);
      const avg = recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
      this.onFps(Math.round(1 / Math.max(0.001, avg)));
      // Gentle adaptive DPR: only if the device is clearly struggling.
      if (avg > 0.032 && this._frameTimes.length > 100 && this._qualityDrops < 2 && this.dpr > 1.05 && !this.reduced) {
        this._qualityDrops += 1;
        this.dpr = Math.max(1, this.dpr * 0.78);
        this._frameTimes = [];
        this._initCanvas();
      }
    }
  }

  _drawOnce() {
    if (!this.engine) return;
    this.engine.update(1 / 60);
  }

  /** Draw one frame immediately (used after pause/param changes). */
  refresh() {
    this._drawOnce();
  }

  get canvasEl() {
    return this.canvas;
  }
}
