import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, commit, createHistory, redo, seconds, undo, type History } from '../src';
import { basic, vclip } from './helpers';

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
