import type { EffectInstance, ParamValue } from './types';

export const MAX_EFFECTS_PER_CLIP = 32;

const validValue = (v: unknown): v is ParamValue =>
  (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 200);

/** Structural problems of one effect instance, or null. Which parameters exist is the definition's business, not the core's. */
export function effectProblem(e: unknown): string | null {
  if (typeof e !== 'object' || e === null) return 'an effect must be an object';
  const i = e as Partial<EffectInstance>;
  if (typeof i.id !== 'string' || !i.id) return 'an effect needs an id';
  if (typeof i.effect !== 'string' || !i.effect) return 'an effect needs the id of its definition';
  if (typeof i.enabled !== 'boolean') return 'enabled must be true or false';
  if (i.version !== undefined && typeof i.version !== 'string') return 'version must be a string';
  if (typeof i.params !== 'object' || i.params === null || Array.isArray(i.params)) return 'params must be an object';
  for (const [k, v] of Object.entries(i.params)) if (!validValue(v)) return `parameter "${k}" must be a finite number, a boolean or a short string`;
  return null;
}

export const paramsProblem = (params: Record<string, unknown>): string | null => {
  for (const [k, v] of Object.entries(params)) if (!validValue(v)) return `parameter "${k}" must be a finite number, a boolean or a short string`;
  return null;
};
