import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, commit, commitAll, createHistory, findClip, redo, seconds, undo, type History } from '../src';
import { basic, media, vclip } from './helpers';

const step = (h: History, cmd: Parameters<typeof commit>[1]): History => {
  const r = commit(h, cmd);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const count = (h: History) => h.present.tracks[0]!.clips.length;

describe('history', () => {
  it('undoes and redoes edits', () => {
    let h = createHistory(basic());
    h = step(h, { type: 'splitClip', clipId: 'a', at: seconds(2), newClipId: 'b' });
    h = step(h, { type: 'addClip', trackId: 'v1', clip: vclip('c', 6, 1) });
    expect(count(h)).toBe(3);
    h = undo(h); expect(count(h)).toBe(2);
    h = undo(h); expect(count(h)).toBe(1);
    expect(canUndo(h)).toBe(false);
    h = redo(h); h = redo(h); expect(count(h)).toBe(3);
    expect(canRedo(h)).toBe(false);
  });

  it('a new edit clears the redo stack', () => {
    let h = createHistory(basic());
    h = step(h, { type: 'splitClip', clipId: 'a', at: seconds(2), newClipId: 'b' });
    h = undo(h);
    expect(canRedo(h)).toBe(true);
    h = step(h, { type: 'addClip', trackId: 'v1', clip: vclip('c', 6, 1) });
    expect(canRedo(h)).toBe(false);
  });

  it('a failed command leaves history untouched', () => {
    const h = createHistory(basic());
    const r = commit(h, { type: 'removeClip', clipId: 'missing' });
    expect(r.ok).toBe(false);
    expect(h.past.length).toBe(0);
  });

  it('keeps at most `limit` snapshots', () => {
    let h = createHistory(basic(), 3);
    for (let i = 0; i < 6; i++) h = step(h, { type: 'addClip', trackId: 'v1', clip: vclip(`n${i}`, 10 + i, 0.5) });
    expect(h.past.length).toBe(3);
  });

  it('shares structure between versions', () => {
    let h = createHistory(basic());
    const before = h.present;
    h = step(h, { type: 'setSettings', settings: { fps: 60 } });
    expect(h.present.tracks).toBe(before.tracks); // untouched branches are the same objects
    expect(h.present.media).toBe(before.media);
  });
});

describe('commitAll', () => {
  const importCmds = [
    { type: 'addMedia', media: media('m2', 5) },
    { type: 'addTrack', trackId: 'v2', kind: 'video' },
    { type: 'addClip', trackId: 'v2', clip: vclip('x', 0, 2, { mediaId: 'm2' }) },
  ] as const;

  it('applies several commands as a single undo step', () => {
    const h0 = createHistory(basic());
    const r = commitAll(h0, importCmds);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.past.length).toBe(1);
    expect(Object.keys(r.value.present.media)).toEqual(['m1', 'm2']);
    expect(r.value.present.tracks.length).toBe(2);
    const back = undo(r.value);
    expect(back.present).toBe(h0.present);
  });

  it('is all or nothing', () => {
    const h0 = createHistory(basic());
    const r = commitAll(h0, [importCmds[0], { type: 'removeClip', clipId: 'nope' }]);
    expect(r.ok).toBe(false);
    expect(h0.present.media.m2).toBeUndefined();
  });
});

describe('findClip', () => {
  it('finds a clip with its track, or nothing', () => {
    const p = basic();
    const f = findClip(p, 'a');
    expect([f?.track.id, f?.trackIndex, f?.clip.id]).toEqual(['v1', 0, 'a']);
    expect(findClip(p, 'zzz')).toBeUndefined();
  });
});
