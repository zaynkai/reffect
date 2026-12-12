import { describe, expect, it } from 'vitest';
import { frameTime } from '../src';
import { demuxVideo, displaySize } from '../src/media';
import { fixture, h264 } from './fixtures';

describe('demuxVideo', () => {
  it('reads an H.264 file with B-frames', async () => {
    const v = await h264();
    expect(v.info.codec.startsWith('avc1.')).toBe(true);
    expect([v.info.width, v.info.height, v.info.sampleCount]).toEqual([320, 240, 90]);
    expect(v.info.description).toBeInstanceOf(Uint8Array);
    expect(v.info.durationUs).toBeGreaterThanOrEqual(3_000_000 - 1);
    expect(v.samples.every((s) => s.data.byteLength === s.size && s.size > 0)).toBe(true);
  });

  it('finds the key frames (every 30 frames) and starts on one', async () => {
    const v = await h264();
    expect(v.samples.flatMap((s) => (s.isSync ? [s.index] : []))).toEqual([0, 30, 60]);
  });

  it('normalizes timestamps to microseconds starting at 0', async () => {
    const v = await h264();
    const byPresentation = [...v.samples].sort((a, b) => a.cts - b.cts);
    expect(byPresentation[0]!.cts).toBe(0);
    byPresentation.forEach((s, k) => expect(s.cts).toBe(frameTime(k, 30)));
  });

  it('keeps decode order, which differs from presentation order when B-frames exist', async () => {
    const v = await h264();
    expect(v.samples.some((s, i) => i > 0 && s.cts < v.samples[i - 1]!.cts)).toBe(true);
    expect(v.samples.every((s, i) => i === 0 || s.dts > v.samples[i - 1]!.dts)).toBe(true);
  });

  it('reads a VP9 file too', async () => {
    const r = await demuxVideo(fixture('clip-vp9.mp4'));
    expect(r.ok).toBe(true);
    if (r.ok) expect([r.value.info.codec.slice(0, 4), r.value.info.sampleCount]).toEqual(['vp09', 90]);
  });

  it('reads the rotation recorded by phones, and swaps the display size', async () => {
    const plain = await demuxVideo(fixture('clip-h264-b.mp4'));
    const rotated = await demuxVideo(fixture('clip-h264-rot.mp4'));
    expect(plain.ok && plain.value.info.rotation).toBe(0);
    expect(plain.ok && displaySize(plain.value.info)).toEqual({ width: 320, height: 240 });
    // the fixture carries a 90 degree counter-clockwise display matrix, which is 270 clockwise
    expect(rotated.ok && rotated.value.info.rotation).toBe(270);
    expect(rotated.ok && displaySize(rotated.value.info)).toEqual({ width: 240, height: 320 });
  });

  it('reports unreadable input instead of throwing', async () => {
    const junk = new Uint8Array(4096).map((_, i) => (i * 31) % 251);
    for (const bad of [new Uint8Array(0), junk, fixture('clip-h264-b.mp4').slice(0, 1500)]) {
      const r = await demuxVideo(bad);
      expect(r.ok === false && r.error.code).toBe('media-unreadable');
    }
  });

  it('accepts a view into a larger buffer', async () => {
    const f = fixture('clip-h264-b.mp4');
    const padded = new Uint8Array(f.length + 100);
    padded.set(f, 50);
    const r = await demuxVideo(padded.subarray(50, 50 + f.length));
    expect(r.ok && r.value.info.sampleCount).toBe(90);
  });
});
