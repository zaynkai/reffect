import { describe, expect, it } from 'vitest';
import { IDENTITY_TRANSFORM, planFrame, projectDuration, seconds } from '../src';
import { build, media, tclip, vclip } from './helpers';

const project = () =>
  build(
    { type: 'addMedia', media: media('m1', 20) },
    { type: 'addTrack', trackId: 'v1', kind: 'video' },
    { type: 'addTrack', trackId: 't1', kind: 'text' },
    { type: 'addTrack', trackId: 'e1', kind: 'effect' },
    { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 4, { sourceStart: seconds(2), speed: 2 }) },
    { type: 'addClip', trackId: 't1', clip: tclip('t', 1, 2) },
    { type: 'addClip', trackId: 'e1', clip: { id: 'fx', kind: 'effect', start: seconds(2), duration: seconds(2), effect: 'flash', intensity: 1 } },
  );

describe('planFrame', () => {
  it('maps timeline time to source time using start offset and speed', () => {
    const plan = planFrame(project(), seconds(1.5));
    const v = plan.layers[0]!;
    expect(v.kind).toBe('video');
    // 1.5s into a clip at 2x, starting at source 2s => 2 + 3 = 5s
    expect(v.kind === 'video' && v.sourceTime).toBe(seconds(5));
  });

  it('orders layers bottom to top by track order', () => {
    expect(planFrame(project(), seconds(2.5)).layers.map((l) => l.kind)).toEqual(['video', 'text', 'effect']);
  });

  it('has half-open intervals: a clip is active at start, not at end', () => {
    const p = project();
    expect(planFrame(p, seconds(1)).layers.map((l) => l.kind)).toEqual(['video', 'text']);
    expect(planFrame(p, seconds(3)).layers.map((l) => l.kind)).toEqual(['video', 'effect']); // text ended at 3s
    expect(planFrame(p, seconds(4)).layers).toEqual([]);
  });

  it('reports effect progress from 0 to 1', () => {
    const e = planFrame(project(), seconds(3)).layers.find((l) => l.kind === 'effect');
    expect(e && e.kind === 'effect' && e.progress).toBeCloseTo(0.5);
  });

  it('skips hidden tracks', () => {
    const p = project();
    const hidden = { ...p, tracks: p.tracks.map((t) => (t.id === 't1' ? { ...t, hidden: true } : t)) };
    expect(planFrame(hidden, seconds(2.5)).layers.map((l) => l.kind)).toEqual(['video', 'effect']);
  });

  it('carries output size and identity transform defaults', () => {
    const plan = planFrame(project(), 0);
    expect([plan.width, plan.height]).toEqual([1080, 1920]);
    expect(plan.layers[0]!.kind === 'video' && plan.layers[0]!.transform).toEqual(IDENTITY_TRANSFORM);
  });
});

describe('projectDuration', () => {
  it('is the end of the last clip on any track', () => {
    expect(projectDuration(project())).toBe(seconds(4));
    expect(projectDuration(build())).toBe(0);
  });
});
