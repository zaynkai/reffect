import type { ParamValue } from '../core/types';
import { evalExpr, type EffectDefinition, type FilterPass } from './definition';

const REFERENCE_HEIGHT = 1080;
const r = (n: number, digits = 3) => Number(n.toFixed(digits));
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** One step as a CSS filter function, or null when it changes nothing. */
function step(pass: FilterPass, params: Record<string, ParamValue>, frameHeight: number): string | null {
  const v = evalExpr(pass.amount, params);
  switch (pass.fn) {
    case 'blur': { const px = (Math.max(0, v) * frameHeight) / REFERENCE_HEIGHT; return px > 0 ? `blur(${r(px, 2)}px)` : null; }
    case 'brightness': case 'contrast': case 'saturate': return v === 1 ? null : `${pass.fn}(${r(Math.max(0, v))})`;
    case 'grayscale': case 'sepia': case 'invert': { const a = clamp(v, 0, 1); return a > 0 ? `${pass.fn}(${r(a)})` : null; }
    case 'hue-rotate': return v % 360 === 0 ? null : `hue-rotate(${r(v, 1)}deg)`;
  }
}

/**
 * The CSS `filter` value for a filter effect with these (already resolved) settings, for a frame this many
 * pixels tall. Empty string when the effect changes nothing.
 */
export function filterString(def: EffectDefinition, params: Record<string, ParamValue>, frameHeight: number): string {
  if (def.render.type !== 'filter') return '';
  return def.render.passes.map((p) => step(p, params, frameHeight)).filter(Boolean).join(' ');
}
