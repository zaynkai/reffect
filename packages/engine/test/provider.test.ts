import { describe, expect, it } from 'vitest';
import { frameTime } from '../src';
import { FrameProvider, type DecoderPort, type FrameLike } from '../src/media';
import type { DemuxedSample } from '../src/media';
import { h264 } from './fixtures';

interface FakeFrame extends FrameLike { closed: boolean }

/** A decoder that records what it is asked to do and tracks frame lifetimes. */
class FakePort implements DecoderPort<FakeFrame> {
  calls: { first: number; last: number; count: number }[] = [];
  created: FakeFrame[] = [];
  active = 0;
  maxActive = 0;
  failNext = false;
  disposed = false;

  async decode(samples: readonly DemuxedSample[], keep: (ts: number) => boolean): Promise<FakeFrame[]> {
    this.active++; this.maxActive = Math.max(this.maxActive, this.active);
    try {
      await new Promise((r) => setTimeout(r, 1));
      if (this.failNext) { this.failNext = false; throw new Error('decoder error'); }
      expect(samples[0]!.isSync).toBe(true); // a run must start on a key frame
      this.calls.push({ first: samples[0]!.index, last: samples[samples.length - 1]!.index, count: samples.length });
      const out: FakeFrame[] = [];
      for (const s of samples) {
        if (!keep(s.cts)) continue; // the real port closes unwanted frames right away; the fake never makes them
        const f: FakeFrame = { timestamp: s.cts, closed: false, close() { this.closed = true; } };
        this.created.push(f); out.push(f);
      }
      return out;
    } finally { this.active--; }
  }
  dispose() { this.disposed = true; }
  get open() { return this.created.filter((f) => !f.closed).length; }
}

const setup = async (opts?: { cacheSize?: number; prefetch?: number }) => {
  const v = await h264();
  const port = new FakePort();
  return { v, port, p: new FrameProvider(v.samples, port, opts) };
};

describe('FrameProvider', () => {
  it('returns the frame shown at time t, including between frames and out of range', async () => {
    const { p } = await setup();
    expect((await p.getFrame(0)).timestamp).toBe(0);
    expect((await p.getFrame(frameTime(10, 30) + 5)).timestamp).toBe(frameTime(10, 30));
    expect((await p.getFrame(-5)).timestamp).toBe(0);
    expect((await p.getFrame(99_000_000)).timestamp).toBe(frameTime(89, 30));
  });

  it('serves sequential requests inside the prefetch window from one decode run', async () => {
    const { p, port } = await setup({ prefetch: 8 });
    for (let k = 0; k <= 8; k++) expect((await p.getFrame(frameTime(k, 30))).timestamp).toBe(frameTime(k, 30));
    expect(p.stats).toMatchObject({ requests: 9, cacheHits: 8, decodeRuns: 1 });
    expect(port.calls).toHaveLength(1);
  });

  it('decodes a random seek from the key frame of its GOP', async () => {
    const { p, port } = await setup({ prefetch: 0 });
    await p.getFrame(frameTime(75, 30));
    expect(port.calls[0]!.first).toBe(60);
  });

  it('runs concurrent requests one at a time and answers each correctly', async () => {
    const { p, port } = await setup({ prefetch: 2 });
    const times = [80, 5, 45, 5, 80, 31].map((k) => frameTime(k, 30));
    const frames = await Promise.all(times.map((t) => p.getFrame(t)));
    expect(frames.map((f) => f.timestamp)).toEqual(times);
    expect(port.maxActive).toBe(1);
  });

  it('survives a decoder failure and keeps serving later requests', async () => {
    const { p, port } = await setup();
    port.failNext = true;
    await expect(p.getFrame(frameTime(40, 30))).rejects.toThrow('decoder error');
    expect((await p.getFrame(frameTime(40, 30))).timestamp).toBe(frameTime(40, 30));
  });

  it('never keeps more frames open than the cache allows, and closes everything on dispose', async () => {
    const { p, port } = await setup({ cacheSize: 10, prefetch: 4 });
    for (const k of [0, 50, 12, 70, 33, 89, 3, 61, 29, 30]) {
      await p.getFrame(frameTime(k, 30));
      expect(port.open).toBeLessThanOrEqual(10);
    }
    p.dispose();
    expect(port.open).toBe(0);
    expect(port.disposed).toBe(true);
    await expect(p.getFrame(0)).rejects.toThrow('disposed');
  });

  it('raises a too-small cache so the requested frame always survives its own prefetch', async () => {
    const { p } = await setup({ cacheSize: 1, prefetch: 6 });
    expect((await p.getFrame(frameTime(20, 30))).timestamp).toBe(frameTime(20, 30));
  });
});
