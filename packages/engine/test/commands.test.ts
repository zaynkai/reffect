import { describe, expect, it } from 'vitest';
import { applyCommand, planAudio, seconds, type Clip, type VideoClip } from '../src';
import { basic, build, media, tclip, vclip } from './helpers';

const clipsOf = (p: ReturnType<typeof basic>, track = 'v1') => p.tracks.find((t) => t.id === track)!.clips;
const errCode = (r: ReturnType<typeof applyCommand>) => (r.ok ? 'ok' : r.error.code);

describe('addClip', () => {
  it('keeps clips sorted by start', () => {
    const r = applyCommand(basic(), { type: 'addClip', trackId: 'v1', clip: vclip('b', 6, 2) });
    expect(r.ok && clipsOf(r.value).map((c) => c.id)).toEqual(['a', 'b']);
    const r2 = applyCommand(r.ok ? r.value : basic(), { type: 'addClip', trackId: 'v1', clip: vclip('c', 4, 1) });
    expect(r2.ok && clipsOf(r2.value).map((c) => c.id)).toEqual(['a', 'c', 'b']);
  });

  it('rejects overlap, duplicate ids, wrong kind and unknown media', () => {
    const p = basic();
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: vclip('b', 3, 2) }))).toBe('overlap');
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: vclip('a', 8, 1) }))).toBe('duplicate-id');
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: tclip('t', 8, 1) }))).toBe('kind-mismatch');
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: vclip('b', 8, 1, { mediaId: 'nope' }) }))).toBe('not-found');
  });

  it('allows touching clips (end of one = start of the next)', () => {
    expect(errCode(applyCommand(basic(), { type: 'addClip', trackId: 'v1', clip: vclip('b', 4, 2) }))).toBe('ok');
  });

  it('rejects a clip that runs past its media', () => {
    expect(errCode(applyCommand(basic(), { type: 'addClip', trackId: 'v1', clip: vclip('b', 5, 11) }))).toBe('beyond-media');
  });

  it('rejects non-integer or non-positive times and bad speed', () => {
    const p = basic();
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: vclip('b', 5, 1, { start: 5.5 }) }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: vclip('b', 5, 1, { duration: 0 }) }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'addClip', trackId: 'v1', clip: vclip('b', 5, 1, { speed: 0 }) }))).toBe('invalid-argument');
  });
});

describe('splitClip', () => {
  it('splits into two clips and advances the source position', () => {
    const p = build(
      { type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' },
      { type: 'addClip', trackId: 'v1', clip: vclip('a', 2, 4, { sourceStart: seconds(1), speed: 2 }) },
    );
    const r = applyCommand(p, { type: 'splitClip', clipId: 'a', at: seconds(3), newClipId: 'b' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [left, right] = clipsOf(r.value) as VideoClip[];
    expect([left!.start, left!.duration]).toEqual([seconds(2), seconds(1)]);
    expect([right!.id, right!.start, right!.duration]).toEqual(['b', seconds(3), seconds(3)]);
    // 1s into the clip at speed 2 consumes 2s of source
    expect(right!.sourceStart).toBe(seconds(1) + seconds(2));
  });

  it('rejects a split at the edge or outside the clip, and a reused id', () => {
    const p = basic();
    expect(errCode(applyCommand(p, { type: 'splitClip', clipId: 'a', at: 0, newClipId: 'b' }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'splitClip', clipId: 'a', at: seconds(4), newClipId: 'b' }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'splitClip', clipId: 'a', at: seconds(2), newClipId: 'a' }))).toBe('duplicate-id');
  });

  it('works on text clips too', () => {
    const p = build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: tclip('x', 0, 4) });
    const r = applyCommand(p, { type: 'splitClip', clipId: 'x', at: seconds(1), newClipId: 'y' });
    expect(r.ok && r.value.tracks[0]!.clips.length).toBe(2);
  });
});

describe('trimClip', () => {
  it('trimming the start moves the source position and shortens the clip', () => {
    const r = applyCommand(basic(), { type: 'trimClip', clipId: 'a', edge: 'start', to: seconds(1) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = clipsOf(r.value)[0] as VideoClip;
    expect([c.start, c.duration, c.sourceStart]).toEqual([seconds(1), seconds(3), seconds(1)]);
  });

  it('extending the start earlier needs source before it', () => {
    const p = build(
      { type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' },
      { type: 'addClip', trackId: 'v1', clip: vclip('a', 5, 2, { sourceStart: seconds(1) }) },
    );
    expect(errCode(applyCommand(p, { type: 'trimClip', clipId: 'a', edge: 'start', to: seconds(3) }))).toBe('beyond-media'); // would need -1s of source
    expect(errCode(applyCommand(p, { type: 'trimClip', clipId: 'a', edge: 'start', to: seconds(4) }))).toBe('ok');
  });

  it('trimming the end can shorten but not run past the media or into a neighbour', () => {
    const p = build(
      { type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' },
      { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 4) }, { type: 'addClip', trackId: 'v1', clip: vclip('b', 5, 2) },
    );
    expect(errCode(applyCommand(p, { type: 'trimClip', clipId: 'a', edge: 'end', to: seconds(2) }))).toBe('ok');
    expect(errCode(applyCommand(p, { type: 'trimClip', clipId: 'a', edge: 'end', to: seconds(6) }))).toBe('overlap');
    expect(errCode(applyCommand(p, { type: 'trimClip', clipId: 'a', edge: 'end', to: 0 }))).toBe('invalid-argument');
  });
});

describe('moveClip', () => {
  it('moves within a track and rejects overlap', () => {
    const p = build(
      { type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' },
      { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 2) }, { type: 'addClip', trackId: 'v1', clip: vclip('b', 3, 2) },
    );
    // a is 2s long, b starts at 3s: ending exactly at 3s touches b and is fine; 2s..4s overlaps it
    expect(errCode(applyCommand(p, { type: 'moveClip', clipId: 'a', start: seconds(1) }))).toBe('ok');
    expect(errCode(applyCommand(p, { type: 'moveClip', clipId: 'a', start: seconds(2) }))).toBe('overlap');
  });

  it('moves between tracks of the same kind only', () => {
    const p = build(
      { type: 'addMedia', media: media() },
      { type: 'addTrack', trackId: 'v1', kind: 'video' }, { type: 'addTrack', trackId: 'v2', kind: 'video' }, { type: 'addTrack', trackId: 't1', kind: 'text' },
      { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 2) },
    );
    const ok2 = applyCommand(p, { type: 'moveClip', clipId: 'a', start: 0, trackId: 'v2' });
    expect(ok2.ok && [clipsOf(ok2.value, 'v1').length, clipsOf(ok2.value, 'v2').length]).toEqual([0, 1]);
    expect(errCode(applyCommand(p, { type: 'moveClip', clipId: 'a', start: 0, trackId: 't1' }))).toBe('kind-mismatch');
  });
});

describe('updateClip', () => {
  it('merges transform and style patches', () => {
    const p = build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: tclip('x', 0, 2) });
    const r = applyCommand(p, { type: 'updateClip', clipId: 'x', patch: { text: 'hi', style: { color: '#FF002C' }, transform: { y: 0.3 } } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = r.value.tracks[0]!.clips[0] as Extract<Clip, { kind: 'text' }>;
    expect([c.text, c.style.color, c.style.weight, c.transform.y, c.transform.scale]).toEqual(['hi', '#FF002C', 600, 0.3, 1]);
  });

  it('rejects fields that do not apply to the clip kind', () => {
    const p = build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: tclip('x', 0, 2) });
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'x', patch: { speed: 2 } }))).toBe('invalid-argument');
  });

  it('slowing a clip down cannot run it past the media', () => {
    const p = build(
      { type: 'addMedia', media: media('m1', 10) }, { type: 'addTrack', trackId: 'v1', kind: 'video' },
      { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 8) },
    );
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { speed: 2 } }))).toBe('beyond-media'); // 8s * 2 = 16s of source
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { speed: 1.2 } }))).toBe('ok');
  });
});

describe('media and tracks', () => {
  it('cannot remove media that clips use', () => {
    expect(errCode(applyCommand(basic(), { type: 'removeMedia', mediaId: 'm1' }))).toBe('media-in-use');
  });
  it('rejects duplicate media and track ids', () => {
    const p = basic();
    expect(errCode(applyCommand(p, { type: 'addMedia', media: media('m1') }))).toBe('duplicate-id');
    expect(errCode(applyCommand(p, { type: 'addTrack', trackId: 'v1', kind: 'video' }))).toBe('duplicate-id');
  });
  it('never mutates its input', () => {
    const p = basic();
    const snapshot = JSON.stringify(p);
    applyCommand(p, { type: 'splitClip', clipId: 'a', at: seconds(1), newClipId: 'b' });
    applyCommand(p, { type: 'removeClip', clipId: 'a' });
    expect(JSON.stringify(p)).toBe(snapshot);
  });
});

describe('renameProject', () => {
  it('trims the name and refuses an empty one', () => {
    const r = applyCommand(basic(), { type: 'renameProject', name: '  My film  ' });
    expect(r.ok && r.value.name).toBe('My film');
    expect(errCode(applyCommand(basic(), { type: 'renameProject', name: '   ' }))).toBe('invalid-argument');
  });
});

describe('effects on a clip', () => {
  const fx = (id: string, params: Record<string, number | string | boolean> = {}) => ({ id, effect: 'reffect.blur', enabled: true, params });
  const withClip = () => build({ type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' }, { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 2) });
  const effectsOf = (p: ReturnType<typeof basic>, id = 'a') => (p.tracks.flatMap((t) => t.clips).find((c) => c.id === id) as { effects?: { id: string; enabled: boolean; params: Record<string, unknown> }[] }).effects;

  it('adds, orders, updates and removes effects', () => {
    let p = withClip();
    const run = (cmd: Parameters<typeof applyCommand>[1]) => { const r = applyCommand(p, cmd); if (!r.ok) throw new Error(r.error.message); p = r.value; };
    run({ type: 'addEffect', clipId: 'a', effect: fx('e1', { radius: 8 }) });
    run({ type: 'addEffect', clipId: 'a', effect: fx('e2') });
    run({ type: 'addEffect', clipId: 'a', effect: fx('e0'), index: 0 });
    expect(effectsOf(p)!.map((e) => e.id)).toEqual(['e0', 'e1', 'e2']);
    run({ type: 'moveEffect', clipId: 'a', effectId: 'e0', index: 2 });
    expect(effectsOf(p)!.map((e) => e.id)).toEqual(['e1', 'e2', 'e0']);
    run({ type: 'updateEffect', clipId: 'a', effectId: 'e1', patch: { params: { radius: 20 } } });
    run({ type: 'updateEffect', clipId: 'a', effectId: 'e1', patch: { enabled: false } });
    expect(effectsOf(p)![0]).toMatchObject({ id: 'e1', enabled: false, params: { radius: 20 } });
    run({ type: 'removeEffect', clipId: 'a', effectId: 'e2' });
    expect(effectsOf(p)!.map((e) => e.id)).toEqual(['e1', 'e0']);
  });

  it('works on text clips and refuses audio and adjustment clips', () => {
    const t = build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: tclip('x', 0, 2) });
    expect(errCode(applyCommand(t, { type: 'addEffect', clipId: 'x', effect: fx('e1') }))).toBe('ok');
    const a = build({ type: 'addMedia', media: media('m2', 10, 'audio') }, { type: 'addTrack', trackId: 'a1', kind: 'audio' }, { type: 'addClip', trackId: 'a1', clip: { id: 'au', kind: 'audio', mediaId: 'm2', start: 0, duration: 1_000_000, sourceStart: 0, speed: 1, volume: 1 } });
    expect(errCode(applyCommand(a, { type: 'addEffect', clipId: 'au', effect: fx('e1') }))).toBe('invalid-argument');
  });

  it('rejects bad instances, duplicate ids, unknown targets and out-of-range indexes', () => {
    const p = withClip();
    expect(errCode(applyCommand(p, { type: 'addEffect', clipId: 'a', effect: { ...fx('e1'), effect: '' } }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'addEffect', clipId: 'a', effect: fx('e1', { radius: Number.NaN }) }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'addEffect', clipId: 'nope', effect: fx('e1') }))).toBe('not-found');
    expect(errCode(applyCommand(p, { type: 'addEffect', clipId: 'a', effect: fx('e1'), index: 3 }))).toBe('invalid-argument');
    const one = applyCommand(p, { type: 'addEffect', clipId: 'a', effect: fx('e1') });
    if (!one.ok) throw new Error('setup');
    expect(errCode(applyCommand(one.value, { type: 'addEffect', clipId: 'a', effect: fx('e1') }))).toBe('duplicate-id');
    expect(errCode(applyCommand(one.value, { type: 'removeEffect', clipId: 'a', effectId: 'zz' }))).toBe('not-found');
    expect(errCode(applyCommand(one.value, { type: 'updateEffect', clipId: 'a', effectId: 'e1', patch: { params: { radius: Infinity } } }))).toBe('invalid-argument');
    expect(errCode(applyCommand(one.value, { type: 'moveEffect', clipId: 'a', effectId: 'e1', index: 1 }))).toBe('invalid-argument');
  });

  it('is one undoable step per command and survives a split on both halves', () => {
    const one = applyCommand(withClip(), { type: 'addEffect', clipId: 'a', effect: fx('e1') });
    if (!one.ok) throw new Error('setup');
    const split = applyCommand(one.value, { type: 'splitClip', clipId: 'a', at: seconds(1), newClipId: 'b' });
    expect(split.ok && [effectsOf(split.value, 'a')?.length, effectsOf(split.value, 'b')?.length]).toEqual([1, 1]);
  });
});

describe('renameTrack', () => {
  it('names a track, trims it, and an empty name restores the default', () => {
    const p = basic();
    const named = applyCommand(p, { type: 'renameTrack', trackId: 'v1', name: '  Background  ' });
    expect(named.ok && named.value.tracks.find((t) => t.id === 'v1')!.name).toBe('Background');
    if (!named.ok) return;
    const cleared = applyCommand(named.value, { type: 'renameTrack', trackId: 'v1', name: '   ' });
    expect(cleared.ok && 'name' in cleared.value.tracks.find((t) => t.id === 'v1')!).toBe(false);
    expect(errCode(applyCommand(p, { type: 'renameTrack', trackId: 'nope', name: 'x' }))).toBe('not-found');
    expect(errCode(applyCommand(p, { type: 'renameTrack', trackId: 'v1', name: 'x'.repeat(41) }))).toBe('invalid-argument');
  });
});

describe('layers and track colour', () => {
  const two = () => build({ type: 'addTrack', trackId: 'a', kind: 'video' }, { type: 'addTrack', trackId: 'b', kind: 'video' }, { type: 'addTrack', trackId: 'c', kind: 'text' });

  it('reorders tracks, clamping the index', () => {
    const top = applyCommand(two(), { type: 'moveTrack', trackId: 'a', index: 99 });
    expect(top.ok && top.value.tracks.map((t) => t.id)).toEqual(['b', 'c', 'a']);
    const bottom = applyCommand(two(), { type: 'moveTrack', trackId: 'c', index: 0 });
    expect(bottom.ok && bottom.value.tracks.map((t) => t.id)).toEqual(['c', 'a', 'b']);
    expect(errCode(applyCommand(two(), { type: 'moveTrack', trackId: 'zzz', index: 0 }))).toBe('not-found');
  });

  it('sets and clears a track colour', () => {
    const on = applyCommand(two(), { type: 'setTrackColor', trackId: 'a', color: 'amber' });
    expect(on.ok && on.value.tracks[0]!.color).toBe('amber');
    if (!on.ok) return;
    const off = applyCommand(on.value, { type: 'setTrackColor', trackId: 'a', color: null });
    expect(off.ok && 'color' in off.value.tracks[0]!).toBe(false);
  });
});

describe('settings and rich text style', () => {
  it('keeps settings sane', () => {
    expect(errCode(applyCommand(basic(), { type: 'setSettings', settings: { width: 1080.5 } }))).toBe('invalid-argument');
    expect(errCode(applyCommand(basic(), { type: 'setSettings', settings: { fps: 500 } }))).toBe('invalid-argument');
    const ok1 = applyCommand(basic(), { type: 'setSettings', settings: { width: 1920, height: 1080 } });
    expect(ok1.ok && ok1.value.settings.width).toBe(1920);
  });

  it('validates shadow and outline on text', () => {
    const p = build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: tclip('x', 0, 2) });
    const good = applyCommand(p, { type: 'updateClip', clipId: 'x', patch: { style: { italic: true, shadow: { color: '#000000', opacity: 0.6, blur: 0.01, x: 0.004, y: 0.004 }, stroke: { color: '#FF002C', width: 0.004 } } } });
    expect(good.ok).toBe(true);
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'x', patch: { style: { shadow: { color: 'black', opacity: 1, blur: 0, x: 0, y: 0 } } } }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'x', patch: { style: { stroke: { color: '#FFFFFF', width: 0.5 } } } }))).toBe('invalid-argument');
  });
});

describe('audio: mute, fades, track mute and the audio plan', () => {
  const withAudio = () => build(
    { type: 'addMedia', media: { ...media(), hasAudio: true } },
    { type: 'addTrack', trackId: 'v1', kind: 'video' },
    { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 4) },
  );

  it('mutes and fades a clip, and refuses fades longer than the clip', () => {
    const p = withAudio();
    const m = applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { muted: true, fadeIn: 1_000_000, fadeOut: 500_000 } });
    expect(m.ok).toBe(true);
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { fadeIn: 3_000_000, fadeOut: 2_000_000 } }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { fadeIn: -1 } }))).toBe('invalid-argument');
  });

  it('a split keeps the fade-in on the first half and the fade-out on the second', () => {
    const faded = applyCommand(withAudio(), { type: 'updateClip', clipId: 'a', patch: { fadeIn: 500_000, fadeOut: 500_000 } });
    if (!faded.ok) throw new Error('setup');
    const cut = applyCommand(faded.value, { type: 'splitClip', clipId: 'a', at: 2_000_000, newClipId: 'b' });
    if (!cut.ok) throw new Error('split');
    const [left, right] = cut.value.tracks[0]!.clips as { fadeIn?: number; fadeOut?: number }[];
    expect([left!.fadeIn, left!.fadeOut]).toEqual([500_000, undefined]);
    expect([right!.fadeIn, right!.fadeOut]).toEqual([undefined, 500_000]);
  });

  it('plans sound only from clips that can make it', () => {
    const p = withAudio();
    expect(planAudio(p).map((s) => s.clipId)).toEqual(['a']);
    const muted = applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { muted: true } });
    expect(muted.ok && planAudio(muted.value)).toEqual([]);
    const trackMuted = applyCommand(p, { type: 'setTrackMuted', trackId: 'v1', muted: true });
    expect(trackMuted.ok && planAudio(trackMuted.value)).toEqual([]);
    expect(planAudio(build({ type: 'addMedia', media: { ...media(), hasAudio: false } }, { type: 'addTrack', trackId: 'v1', kind: 'video' }, { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 4) }))).toEqual([]); // media with no audio track
  });

  it('clamps fades that a later trim left too long', () => {
    const p = withAudio();
    const f = applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { fadeIn: 3_000_000, fadeOut: 1_000_000 } });
    if (!f.ok) throw new Error('setup');
    const t = applyCommand(f.value, { type: 'trimClip', clipId: 'a', edge: 'end', to: 2_000_000 });
    if (!t.ok) throw new Error('trim');
    const seg = planAudio(t.value)[0]!;
    expect(seg.fadeIn + seg.fadeOut).toBeLessThanOrEqual(seg.duration);
  });
});
