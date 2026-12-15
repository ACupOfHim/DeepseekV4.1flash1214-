/* Live "contact prints" for the paper section. Four compact engines run only
 * while their card is visible, sharing one clock, and stop entirely under
 * prefers-reduced-motion (a single finished frame is kept instead). */

import { createEngine, createPalette } from './index.js';

export class Previews {
  constructor({ items, reducedMotion = false }) {
    this.items = items.map(({ mode, palette, seed, params, canvas }) => ({
      mode,
      palette: createPalette(palette),
      paletteId: palette,
      seed,
      params: { ...params },
      canvas,
      ctx: canvas.getContext('2d', { alpha: false }),
      engine: null,
      width: 0,
      height: 0,
      visible: false,
      size: 0,
      resizeTimer: 0,
      ready: false,
    }));
    this.reduced = reducedMotion;
    this.suspended = false;
    this.raf = 0;
    this.nextFrame = 0;
    this.lastUpdate = 0;
    this.hidden = document.hidden;
    this._tick = this._tick.bind(this);
    this._onVisibility = () => {
      this.hidden = document.hidden;
      this._sync();
    };
    document.addEventListener('visibilitychange', this._onVisibility);
    this._observe();
  }

  _observe() {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const item = this.items.find((it) => it.canvas === entry.target);
          if (!item) continue;
          item.visible = entry.isIntersecting;
          if (entry.isIntersecting) this._ensure(item);
        }
        this._sync();
      },
      { rootMargin: '120px 0px 120px 0px', threshold: 0.01 }
    );
    this.io = io;
    for (const item of this.items) {
      io.observe(item.canvas);
      if ('ResizeObserver' in window) {
        const ro = new ResizeObserver(() => {
          window.clearTimeout(item.resizeTimer);
          item.resizeTimer = window.setTimeout(() => {
            if (item.visible && this._sizeChanged(item)) this._build(item);
          }, 140);
        });
        ro.observe(item.canvas);
        item._ro = ro;
      }
    }
  }

  _sizeChanged(item) {
    const rect = item.canvas.getBoundingClientRect();
    return Math.abs(rect.width - item.width) > 1 || Math.abs(rect.height - item.height) > 1;
  }

  _build(item) {
    const rect = item.canvas.getBoundingClientRect();
    const w = Math.max(80, Math.round(rect.width));
    const h = Math.max(80, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    item.width = w;
    item.height = h;
    item.dpr = dpr;
    item.canvas.width = Math.round(w * dpr);
    item.canvas.height = Math.round(h * dpr);
    item.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    item.ctx.globalCompositeOperation = 'source-over';
    item.ctx.globalAlpha = 1;
    item.engine = createEngine(item.mode, item.ctx, {
      width: w,
      height: h,
      seed: item.seed,
      palette: item.palette,
      params: item.params,
      compact: true,
    });
    item.ready = true;
  }

  _ensure(item) {
    if (item.ready) return;
    const rect = item.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this._build(item);
  }

  _sync() {
    const should = !this.reduced && !this.suspended && !this.hidden && this.items.some((it) => it.visible);
    if (should && !this.raf) {
      this.nextFrame = 0;
      this.lastUpdate = performance.now();
      this.raf = requestAnimationFrame(this._tick);
    } else if (!should && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  _tick(now) {
    this.raf = 0;
    if (this.reduced || this.suspended || this.hidden || !this.items.some((it) => it.visible)) return;
    // 30fps is plenty for quiet prints and leaves the main stage breathing room.
    if (now >= this.nextFrame) {
      this.nextFrame = now + 32;
      const dt = Math.min(0.05, Math.max(0.015, (now - this.lastUpdate) / 1000));
      this.lastUpdate = now;
      for (const item of this.items) {
        if (!item.visible || !item.engine) continue;
        item.engine.update(dt);
      }
    }
    if (this.items.some((it) => it.visible)) this.raf = requestAnimationFrame(this._tick);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.io?.disconnect();
    for (const item of this.items) item._ro?.disconnect();
  }

  setSuspended(suspended) {
    this.suspended = Boolean(suspended);
    this._sync();
  }
}
