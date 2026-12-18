import { fail, ok, type Result } from '../core/errors';
import type { EffectInstance, Id, ParamValue } from '../core/types';

/** Text in one language, or per language ("en", "ar", ...). */
export type LocalText = string | Record<string, string>;

export type ParamUnit = 'px' | '%' | 'deg' | 'x';
export type ParamDef =
  | { id: string; type: 'number'; label: LocalText; min: number; max: number; step?: number; default: number; unit?: ParamUnit }
  | { id: string; type: 'color'; label: LocalText; default: string }
  | { id: string; type: 'boolean'; label: LocalText; default: boolean }
  | { id: string; type: 'select'; label: LocalText; options: { value: string; label: LocalText }[]; default: string };

/** A number, or a parameter's value scaled: value * mul + add. */
export type Expr = number | { param: string; mul?: number; add?: number };

/**
 * Drawing steps a host can run today with Canvas 2D filters and later with shaders. `amount` means:
 * blur - pixels at a 1080-pixel-tall frame, scaled to the real height; brightness, contrast, saturate -
 * a ratio, 1 is unchanged; grayscale, sepia, invert - 0..1; hue-rotate - degrees.
 */
export const FILTER_FNS = ['blur', 'brightness', 'contrast', 'saturate', 'hue-rotate', 'grayscale', 'sepia', 'invert'] as const;
export type FilterFn = (typeof FILTER_FNS)[number];
export interface FilterPass { fn: FilterFn; amount: Expr }

/** Effects the engine implements itself. Only the shipped catalogue may use them: they are code, not data. */
export const BUILTIN_RENDERERS = ['chroma-key'] as const;
export type BuiltinRenderer = (typeof BUILTIN_RENDERERS)[number];

export type EffectRender = { type: 'filter'; passes: FilterPass[] } | { type: 'builtin'; name: BuiltinRenderer };

export const EFFECT_CATEGORIES = ['color', 'blur', 'keying', 'stylize', 'distort'] as const;
export type EffectCategory = (typeof EFFECT_CATEGORIES)[number];
export type EffectTarget = 'video' | 'text';

/**
 * An effect as a file: plain data, safe to load from anywhere because it carries no code. A definition from the
 * network can only combine the drawing steps above; it can never run script.
 */
export interface EffectDefinition {
  /** Version of this file format. */
  format: 1;
  /** "namespace.name", lower case: "reffect.blur", "someone.glow". */
  id: string;
  /** major.minor.patch */
  version: string;
  name: LocalText;
  description?: LocalText;
  category?: EffectCategory;
  author?: { name: string; url?: string };
  /** What it can be put on. Default: video and text. */
  targets?: EffectTarget[];
  params: ParamDef[];
  render: EffectRender;
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
const PARAM_ID = /^[a-z][a-zA-Z0-9]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const UNITS: readonly string[] = ['px', '%', 'deg', 'x'];

export const effectTargets = (d: EffectDefinition): EffectTarget[] => d.targets ?? ['video', 'text'];

/** The text in the best matching language: exact, then the language part ("ar-EG" -> "ar"), then English, then any. */
export function localize(text: LocalText, locale: string): string {
  if (typeof text === 'string') return text;
  return text[locale] ?? text[locale.split('-')[0]!] ?? text.en ?? Object.values(text)[0] ?? '';
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function text(v: unknown, what: string, max: number): string | null {
  const ok1 = (s: unknown) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
  if (ok1(v)) return null;
  if (isObj(v) && Object.keys(v).length > 0 && Object.keys(v).length <= 32 && Object.values(v).every(ok1)) return null;
  return `${what} must be text (or text per language) of at most ${max} characters`;
}

/**
 * Checks an effect file and returns a clean copy of it, or says what is wrong. Anything it does not know is
 * dropped, so a definition cannot carry extra behaviour. Pass `allowBuiltin` only for the catalogue the app ships.
 */
export function validateDefinition(raw: unknown, options: { allowBuiltin?: boolean } = {}): Result<EffectDefinition> {
  const bad = (m: string) => fail('invalid-argument', `effect definition: ${m}`);
  if (!isObj(raw)) return bad('must be an object');
  if (raw.format !== 1) return bad('format must be 1');
  if (typeof raw.id !== 'string' || raw.id.length > 80 || !ID.test(raw.id)) return bad('id must look like "namespace.name" in lower case');
  if (typeof raw.version !== 'string' || !VERSION.test(raw.version)) return bad('version must be major.minor.patch');
  let m = text(raw.name, 'name', 80);
  if (m) return bad(m);
  if (raw.description !== undefined && (m = text(raw.description, 'description', 400))) return bad(m);
  if (raw.category !== undefined && !(EFFECT_CATEGORIES as readonly unknown[]).includes(raw.category)) return bad(`category must be one of ${EFFECT_CATEGORIES.join(', ')}`);
  if (raw.author !== undefined) {
    const a = raw.author;
    if (!isObj(a) || typeof a.name !== 'string' || !a.name || a.name.length > 80) return bad('author needs a name');
    if (a.url !== undefined && (typeof a.url !== 'string' || !/^https?:\/\//.test(a.url) || a.url.length > 300)) return bad('author url must be http(s)');
  }
  if (raw.targets !== undefined) {
    const t = raw.targets;
    if (!Array.isArray(t) || t.length === 0 || !t.every((x) => x === 'video' || x === 'text')) return bad('targets must be a list of "video" and/or "text"');
  }

  if (!Array.isArray(raw.params) || raw.params.length > 16) return bad('params must be a list of at most 16');
  const params: ParamDef[] = [];
  const seen = new Map<string, ParamDef['type']>();
  for (const [i, p] of raw.params.entries()) {
    const at = `params[${i}]`;
    if (!isObj(p)) return bad(`${at} must be an object`);
    if (typeof p.id !== 'string' || !PARAM_ID.test(p.id) || p.id.length > 40) return bad(`${at}.id must be a short camelCase name`);
    if (seen.has(p.id)) return bad(`${at}.id "${p.id}" is used twice`);
    if ((m = text(p.label, `${at}.label`, 80))) return bad(m);
    const label = p.label as LocalText;
    switch (p.type) {
      case 'number': {
        if (!num(p.min) || !num(p.max) || !(p.min < p.max)) return bad(`${at} needs finite min < max`);
        if (!num(p.default) || p.default < p.min || p.default > p.max) return bad(`${at}.default must be a number from min to max`);
        if (p.step !== undefined && !(num(p.step) && p.step > 0)) return bad(`${at}.step must be > 0`);
        if (p.unit !== undefined && !UNITS.includes(p.unit as string)) return bad(`${at}.unit must be one of ${UNITS.join(', ')}`);
        params.push({ id: p.id, type: 'number', label, min: p.min, max: p.max, default: p.default, ...(p.step !== undefined ? { step: p.step as number } : {}), ...(p.unit !== undefined ? { unit: p.unit as ParamUnit } : {}) });
        break;
      }
      case 'color':
        if (typeof p.default !== 'string' || !HEX.test(p.default)) return bad(`${at}.default must be #RRGGBB`);
        params.push({ id: p.id, type: 'color', label, default: p.default });
        break;
      case 'boolean':
        if (typeof p.default !== 'boolean') return bad(`${at}.default must be true or false`);
        params.push({ id: p.id, type: 'boolean', label, default: p.default });
        break;
      case 'select': {
        if (!Array.isArray(p.options) || p.options.length < 1 || p.options.length > 32) return bad(`${at}.options must list 1 to 32 choices`);
        const options: { value: string; label: LocalText }[] = [];
        for (const o of p.options) {
          if (!isObj(o) || typeof o.value !== 'string' || !o.value || o.value.length > 60 || text(o.label, 'option label', 80)) return bad(`${at}.options need a value and a label`);
          if (options.some((x) => x.value === o.value)) return bad(`${at}.options repeat "${o.value}"`);
          options.push({ value: o.value, label: o.label as LocalText });
        }
        if (typeof p.default !== 'string' || !options.some((o) => o.value === p.default)) return bad(`${at}.default must be one of the options`);
        params.push({ id: p.id, type: 'select', label, options, default: p.default });
        break;
      }
      default:
        return bad(`${at}.type must be number, color, boolean or select`);
    }
    seen.set(p.id, p.type as ParamDef['type']);
  }

  let render: EffectRender;
  const r = raw.render;
  if (!isObj(r)) return bad('render is required');
  if (r.type === 'builtin') {
    if (!options.allowBuiltin) return bad('built-in renderers are only available to the effects that ship with the app');
    if (!(BUILTIN_RENDERERS as readonly unknown[]).includes(r.name)) return bad('unknown built-in renderer');
    render = { type: 'builtin', name: r.name as BuiltinRenderer };
  } else if (r.type === 'filter') {
    if (!Array.isArray(r.passes) || r.passes.length < 1 || r.passes.length > 8) return bad('render.passes must list 1 to 8 steps');
    const passes: FilterPass[] = [];
    for (const [i, s] of r.passes.entries()) {
      if (!isObj(s) || !(FILTER_FNS as readonly unknown[]).includes(s.fn)) return bad(`render.passes[${i}].fn must be one of ${FILTER_FNS.join(', ')}`);
      const a = s.amount;
      if (num(a)) passes.push({ fn: s.fn as FilterFn, amount: a });
      else if (isObj(a) && typeof a.param === 'string' && seen.get(a.param) === 'number' && (a.mul === undefined || num(a.mul)) && (a.add === undefined || num(a.add))) {
        passes.push({ fn: s.fn as FilterFn, amount: { param: a.param, ...(a.mul !== undefined ? { mul: a.mul as number } : {}), ...(a.add !== undefined ? { add: a.add as number } : {}) } });
      } else return bad(`render.passes[${i}].amount must be a number or point at a number parameter`);
    }
    render = { type: 'filter', passes };
  } else return bad('render.type must be "filter"');

  const def: EffectDefinition = { format: 1, id: raw.id, version: raw.version, name: raw.name as LocalText, params, render };
  if (raw.description !== undefined) def.description = raw.description as LocalText;
  if (raw.category !== undefined) def.category = raw.category as EffectCategory;
  if (raw.author !== undefined) def.author = raw.author as { name: string; url?: string };
  if (raw.targets !== undefined) def.targets = [...new Set(raw.targets as EffectTarget[])];
  return ok(def);
}

/** The settings of an effect with everything made valid: missing or wrong values become the default, numbers are clamped. */
export function resolveParams(def: EffectDefinition, params: Record<string, ParamValue> | undefined): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const p of def.params) {
    const v = params?.[p.id];
    switch (p.type) {
      case 'number': out[p.id] = typeof v === 'number' && Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.default; break;
      case 'color': out[p.id] = typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : p.default; break;
      case 'boolean': out[p.id] = typeof v === 'boolean' ? v : p.default; break;
      case 'select': out[p.id] = typeof v === 'string' && p.options.some((o) => o.value === v) ? v : p.default; break;
    }
  }
  return out;
}

/** A new instance of an effect, with defaults (or the given values) as its settings. */
export function createEffectInstance(def: EffectDefinition, id: Id, overrides?: Record<string, ParamValue>): EffectInstance {
  return { id, effect: def.id, enabled: true, version: def.version, params: resolveParams(def, overrides) };
}

export function evalExpr(e: Expr, params: Record<string, ParamValue>): number {
  if (typeof e === 'number') return e;
  const v = params[e.param];
  return (typeof v === 'number' ? v : 0) * (e.mul ?? 1) + (e.add ?? 0);
}
