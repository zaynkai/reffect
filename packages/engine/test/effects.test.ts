import { describe, expect, it } from 'vitest';
import {
  applyCommand, BUILTIN_EFFECTS, createBuiltinRegistry, createEffectInstance, EffectRegistry, filterString, localize, migrateProject,
  planFrame, resolveParams, seconds, validateDefinition, type EffectDefinition,
} from '../src';
import { basic, build, media, vclip } from './helpers';

const blur = () => BUILTIN_EFFECTS.find((d) => d.id === 'reffect.blur')!;
const custom = (over: Record<string, unknown> = {}) => ({
  format: 1, id: 'someone.glow', version: '1.2.0', name: { en: 'Glow' },
  params: [{ id: 'strength', type: 'number', label: 'Strength', min: 0, max: 100, default: 30, unit: '%' }],
  render: { type: 'filter', passes: [{ fn: 'brightness', amount: { param: 'strength', mul: 0.01, add: 1 } }, { fn: 'blur', amount: 2 }] },
  ...over,
});

describe('the shipped catalogue', () => {
  it('is made of valid definitions with unique ids', () => {
    const ids = new Set<string>();
    for (const d of BUILTIN_EFFECTS) {
      const r = validateDefinition(d, { allowBuiltin: true });
      expect(r.ok, d.id).toBe(true);
      expect(ids.has(d.id)).toBe(false);
      ids.add(d.id);
    }
  });
  it('has an English and an Arabic name and label for everything', () => {
    for (const d of BUILTIN_EFFECTS) {
      for (const t of [d.name, ...d.params.map((p) => p.label)]) expect(typeof t === 'object' && t.en && t.ar, d.id).toBeTruthy();
    }
  });
});

describe('validateDefinition', () => {
  it('accepts a creator file and returns a clean copy without unknown keys', () => {
    const r = validateDefinition({ ...custom(), script: 'alert(1)', render: { ...custom().render, onload: 'x' } });
    expect(r.ok).toBe(true);
    expect(r.ok && JSON.stringify(r.value)).not.toMatch(/alert|onload/);
  });
  it('refuses code-backed renderers from outside the shipped catalogue', () => {
    const r = validateDefinition(custom({ render: { type: 'builtin', name: 'chroma-key' } }));
    expect(r.ok).toBe(false);
    expect(validateDefinition(custom({ render: { type: 'builtin', name: 'chroma-key' } }), { allowBuiltin: true }).ok).toBe(true);
  });
  it.each([
    ['wrong format', { format: 2 }],
    ['bad id', { id: 'Glow' }],
    ['id without namespace', { id: 'glow' }],
    ['bad version', { version: '1.2' }],
    ['empty name', { name: '' }],
    ['unknown category', { category: 'magic' }],
    ['unknown filter', { render: { type: 'filter', passes: [{ fn: 'url', amount: 1 }] } }],
    ['amount points at nothing', { render: { type: 'filter', passes: [{ fn: 'blur', amount: { param: 'ghost' } }] } }],
    ['too many passes', { render: { type: 'filter', passes: Array.from({ length: 9 }, () => ({ fn: 'blur', amount: 1 })) } }],
    ['default out of range', { params: [{ id: 'strength', type: 'number', label: 'S', min: 0, max: 1, default: 5 }] }],
    ['repeated param id', { params: [{ id: 'a', type: 'boolean', label: 'A', default: true }, { id: 'a', type: 'boolean', label: 'A', default: true }] }],
    ['color default not hex', { params: [{ id: 'c', type: 'color', label: 'C', default: 'red' }] }],
    ['select default not an option', { params: [{ id: 's', type: 'select', label: 'S', options: [{ value: 'a', label: 'A' }], default: 'b' }] }],
    ['bad author url', { author: { name: 'X', url: 'javascript:alert(1)' } }],
    ['not an object', null],
  ])('rejects %s', (_name, over) => {
    expect(validateDefinition(over === null ? null : custom(over as Record<string, unknown>)).ok).toBe(false);
  });
});

describe('resolveParams and createEffectInstance', () => {
  it('clamps numbers and replaces wrong values with the default', () => {
    expect(resolveParams(blur(), { radius: 500 })).toEqual({ radius: 100 });
    expect(resolveParams(blur(), { radius: -3 })).toEqual({ radius: 0 });
    expect(resolveParams(blur(), { radius: 'x' })).toEqual({ radius: 8 });
    expect(resolveParams(blur(), undefined)).toEqual({ radius: 8 });
    expect(resolveParams(blur(), { radius: 5, extra: 1 })).toEqual({ radius: 5 });
  });
  it('normalises colours', () => {
    const key = BUILTIN_EFFECTS.find((d) => d.id === 'reffect.chroma-key')!;
    expect(resolveParams(key, { color: '#00ff00' }).color).toBe('#00FF00');
    expect(resolveParams(key, { color: 'green' }).color).toBe('#00FF00');
  });
  it('makes an enabled instance remembering the definition version', () => {
    expect(createEffectInstance(blur(), 'e1', { radius: 12 })).toEqual({ id: 'e1', effect: 'reffect.blur', enabled: true, version: '1.0.0', params: { radius: 12 } });
  });
});

describe('filterString', () => {
  const def = (id: string) => BUILTIN_EFFECTS.find((d) => d.id === id)!;
  it('scales blur with the frame height', () => {
    expect(filterString(blur(), { radius: 10 }, 1080)).toBe('blur(10px)');
    expect(filterString(blur(), { radius: 10 }, 540)).toBe('blur(5px)');
    expect(filterString(blur(), { radius: 0 }, 1080)).toBe('');
  });
  it('turns percentages into ratios and skips no-ops', () => {
    expect(filterString(def('reffect.brightness'), { amount: 150 }, 1080)).toBe('brightness(1.5)');
    expect(filterString(def('reffect.brightness'), { amount: 100 }, 1080)).toBe('');
    expect(filterString(def('reffect.grayscale'), { amount: 100 }, 1080)).toBe('grayscale(1)');
    expect(filterString(def('reffect.hue-rotate'), { angle: -90 }, 1080)).toBe('hue-rotate(-90deg)');
  });
  it('runs several passes in order, with scale and offset', () => {
    const d = validateDefinition(custom());
    expect(d.ok && filterString(d.value, { strength: 50 }, 1080)).toBe('brightness(1.5) blur(2px)');
  });
  it('is empty for built-in renderers', () => {
    expect(filterString(def('reffect.chroma-key'), { color: '#00FF00', similarity: 40, smoothness: 10 }, 1080)).toBe('');
  });
});

describe('EffectRegistry', () => {
  it('holds the catalogue, takes new definitions and keeps the newest version', () => {
    const reg = createBuiltinRegistry(new EffectRegistry());
    expect(reg.list().length).toBe(BUILTIN_EFFECTS.length);
    const rev = reg.revision;
    expect(reg.register(custom())).toBeNull();
    expect(reg.revision).toBeGreaterThan(rev);
    expect(reg.register(custom({ version: '1.10.0', name: { en: 'Glow 2' } }))).toBeNull();
    expect(reg.register(custom({ version: '1.3.0', name: { en: 'Old' } }))).toBeNull();
    expect(localize(reg.get('someone.glow')!.name, 'en')).toBe('Glow 2');
  });
  it('rejects a bad definition with a message and a code-backed one from outside', () => {
    const reg = new EffectRegistry();
    expect(reg.register({ nope: true })).toMatch(/format/);
    expect(reg.register(custom({ render: { type: 'builtin', name: 'chroma-key' } }))).toMatch(/built-in/);
    expect(reg.list()).toEqual([]);
  });
  it('notifies subscribers', () => {
    const reg = new EffectRegistry();
    let n = 0;
    const off = reg.subscribe(() => n++);
    reg.register(custom());
    off();
    reg.register(custom({ version: '2.0.0' }));
    expect(n).toBe(1);
  });
});

describe('localize', () => {
  it('picks the language, then its base, then English, then anything', () => {
    const t = { en: 'Blur', ar: 'تمويه' };
    expect(localize(t, 'ar')).toBe('تمويه');
    expect(localize(t, 'ar-EG')).toBe('تمويه');
    expect(localize(t, 'fr')).toBe('Blur');
    expect(localize({ de: 'Unschärfe' }, 'fr')).toBe('Unschärfe');
    expect(localize('Plain', 'ar')).toBe('Plain');
  });
});

describe('effects in the frame plan', () => {
  it('lists only enabled effects, in order', () => {
    const e = (id: string, enabled: boolean) => ({ id, effect: 'reffect.blur', enabled, params: {} });
    let p = build({ type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' }, { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 2) });
    for (const fx of [e('x', true), e('y', false), e('z', true)]) {
      const r = applyCommand(p, { type: 'addEffect', clipId: 'a', effect: fx });
      if (!r.ok) throw new Error(r.error.message);
      p = r.value;
    }
    const layer = planFrame(p, seconds(1)).layers[0]!;
    expect(layer.kind === 'video' && layer.effects.map((x) => x.id)).toEqual(['x', 'z']);
  });
  it('gives an empty list when a clip has none', () => {
    const layer = planFrame(basic(), seconds(1)).layers[0]!;
    expect(layer.kind === 'video' && layer.effects).toEqual([]);
  });
});

describe('migration 1 -> 2', () => {
  const v1 = (chroma: unknown) => {
    const p = JSON.parse(JSON.stringify(basic()));
    p.schemaVersion = 1;
    p.tracks[0].clips[0].chroma = chroma;
    return p;
  };
  it('turns a chroma key into the clip\'s first effect, as percentages', () => {
    const r = migrateProject(v1({ color: '#00FF00', similarity: 0.4, smoothness: 0.15 }));
    expect(r.ok).toBe(true);
    const clip = r.ok ? (r.value.tracks[0]!.clips[0] as { effects?: unknown[]; chroma?: unknown }) : null;
    expect(clip?.chroma).toBeUndefined();
    expect(clip?.effects).toEqual([{ id: 'fx-a-chroma', effect: 'reffect.chroma-key', enabled: true, params: { color: '#00FF00', similarity: 40, smoothness: 15 } }]);
  });
  it('drops a null key and leaves other clips alone', () => {
    const r = migrateProject(v1(null));
    expect(r.ok && (r.value.tracks[0]!.clips[0] as { effects?: unknown }).effects).toBeUndefined();
    expect(r.ok && r.value.schemaVersion).toBe(2);
  });
});

describe('a stored project with effects', () => {
  it('survives a JSON round trip and rejects duplicate effect ids', () => {
    let p = build({ type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' }, { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 2) });
    const r = applyCommand(p, { type: 'addEffect', clipId: 'a', effect: createEffectInstance(blur() as EffectDefinition, 'e1') });
    if (!r.ok) throw new Error('setup');
    p = r.value;
    expect(migrateProject(JSON.parse(JSON.stringify(p))).ok).toBe(true);
    const dup = JSON.parse(JSON.stringify(p));
    dup.tracks[0].clips[0].effects.push({ ...dup.tracks[0].clips[0].effects[0] });
    const bad = migrateProject(dup);
    expect(bad.ok === false && bad.error.message).toMatch(/duplicate effect id/);
  });
});
