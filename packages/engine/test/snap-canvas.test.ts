import { describe, expect, it } from 'vitest';
import { applyCommand, containScale, keepSizesOnResize, snapSpan, seconds, type TextClip } from '../src';
import { basic, build, tclip } from './helpers';

describe('snapSpan', () => {
  const targets = [0, seconds(2), seconds(5)];
  it('catches the nearest line within range, on either edge of a moved clip', () => {
    // a 1s clip starting at 1.95s: its start is 0.05s from the line at 2s
    expect(snapSpan(seconds(1.95), [0, seconds(1)], targets, seconds(0.1))).toEqual({ start: seconds(2), target: seconds(2) });
    // its end (3.95 + ... ) -> clip 4.02..5.02 : end is 0.02s past the line at 5s
    expect(snapSpan(seconds(4.02), [0, seconds(1)], targets, seconds(0.1))).toEqual({ start: seconds(4), target: seconds(5) });
  });
  it('picks the closest of several candidates', () => {
    expect(snapSpan(seconds(2.04), [0], [seconds(2), seconds(2.1)], seconds(0.2))?.target).toBe(seconds(2));
  });
  it('does nothing out of range, with no targets, or when the range is zero and it is not exact', () => {
    expect(snapSpan(seconds(3), [0], targets, seconds(0.1))).toBeNull();
    expect(snapSpan(seconds(3), [0], [], seconds(1))).toBeNull();
    expect(snapSpan(seconds(2.001), [0], targets, 0)).toBeNull();
  });
  it('can catch on an evenly spaced grid', () => {
    expect(snapSpan(seconds(3.96), [0], [], seconds(0.1), seconds(1))).toEqual({ start: seconds(4), target: seconds(4) });
  });
});

describe('changing the canvas size keeps sizes', () => {
  // projects start at 1080x1920
  const text = (): TextClip => ({
    ...(tclip('t', 0, 2) as TextClip),
    style: { fontFamily: 'x', size: 0.05, weight: 600, color: '#fff', align: 'center', background: null, shadow: { color: '#000', opacity: 0.5, blur: 0.01, x: 0.004, y: 0.004 }, stroke: { color: '#000', width: 0.004 } },
    transform: { x: 0.1, y: -0.2, scale: 1, rotation: 0, opacity: 1 },
  });
  const withText = () => build({ type: 'addTrack', trackId: 't1', kind: 'text' }, { type: 'addClip', trackId: 't1', clip: text() });
  const wide = { type: 'setSettings', settings: { width: 1920, height: 1080 } } as const;

  it('keeps text the same size in pixels', () => {
    const r = applyCommand(withText(), wide);
    const t = r.ok ? (r.value.tracks[0]!.clips[0] as TextClip) : null;
    expect(t && t.style.size * 1080).toBeCloseTo(0.05 * 1920, 3); // 96px before and after
    expect(t && t.style.shadow!.blur * 1080).toBeCloseTo(0.01 * 1920, 3);
    expect(t && t.style.stroke!.width * 1080).toBeCloseTo(0.004 * 1920, 3);
    expect(t && t.transform.x * 1920).toBeCloseTo(0.1 * 1080, 3); // same distance from the centre in pixels
    expect(t && t.transform.y * 1080).toBeCloseTo(-0.2 * 1920, 3);
  });

  it('keeps a video clip the same size in pixels instead of stretching it', () => {
    const before = containScale(1080, 1920, 1920, 1080); // a 1920x1080 clip in a 1080x1920 canvas: 0.5625 pixels per source pixel
    const r = applyCommand(basic(), wide);
    const scale = r.ok ? (r.value.tracks[0]!.clips[0] as { transform: { scale: number } }).transform.scale : 0;
    expect(containScale(1920, 1080, 1920, 1080) * scale).toBeCloseTo(before, 4);
  });

  it('does nothing when only the frame rate changes, and survives a round trip back', () => {
    const p = withText();
    const same = applyCommand(p, { type: 'setSettings', settings: { fps: 24 } });
    expect(same.ok && same.value.tracks).toEqual(p.tracks);
    const there = applyCommand(p, wide);
    const back = there.ok ? applyCommand(there.value, { type: 'setSettings', settings: { width: 1080, height: 1920 } }) : there;
    const t = back.ok ? (back.value.tracks[0]!.clips[0] as TextClip) : null;
    expect(t?.style.size).toBeCloseTo(0.05, 4);
    expect(t?.transform.x).toBeCloseTo(0.1, 4);
  });

  it('is the same project when the size does not change', () => {
    const p = withText();
    expect(keepSizesOnResize(p, p.settings, p.settings)).toBe(p);
  });
});
