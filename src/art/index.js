/* Public entry to the four generative engines. */

import { createSilk } from './modes/silk.js';
import { createOrbit } from './modes/orbit.js';
import { createRipple } from './modes/ripple.js';
import { createPrism } from './modes/prism.js';
import { createPalette, PALETTES, PALETTE_ORDER, paletteSwatchCss } from './palette.js';

export const FACTORIES = {
  silk: createSilk,
  orbit: createOrbit,
  ripple: createRipple,
  prism: createPrism,
};

export function createEngine(mode, ctx, options) {
  const factory = FACTORIES[mode] || createSilk;
  return factory(ctx, options);
}

export { createPalette, PALETTES, PALETTE_ORDER, paletteSwatchCss };
