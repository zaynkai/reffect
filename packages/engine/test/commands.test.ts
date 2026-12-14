import { describe, expect, it } from 'vitest';
import { applyCommand, seconds, type Clip, type VideoClip } from '../src';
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

describe('chroma key', () => {
  const keyed = () => build({ type: 'addMedia', media: media() }, { type: 'addTrack', trackId: 'v1', kind: 'video' }, { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 2) });

  it('sets, validates and removes a key on a video clip', () => {
    const p = keyed();
    const on = applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { chroma: { color: '#00FF00', similarity: 0.4, smoothness: 0.1 } } });
    expect(on.ok && (on.value.tracks[0]!.clips[0] as { chroma?: unknown }).chroma).toEqual({ color: '#00FF00', similarity: 0.4, smoothness: 0.1 });
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { chroma: { color: 'green', similarity: 0.4, smoothness: 0.1 } } }))).toBe('invalid-argument');
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'a', patch: { chroma: { color: '#00FF00', similarity: 2, smoothness: 0.1 } } }))).toBe('invalid-argument');
    if (!on.ok) return;
    const off = applyCommand(on.value, { type: 'updateClip', clipId: 'a', patch: { chroma: null } });
    expect(off.ok && (off.value.tracks[0]!.clips[0] as { chroma?: unknown }).chroma).toBeNull();
  });

  it('does not apply to text clips', () => {
    const p = build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: tclip('x', 0, 2) });
    expect(errCode(applyCommand(p, { type: 'updateClip', clipId: 'x', patch: { chroma: null } }))).toBe('invalid-argument');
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
