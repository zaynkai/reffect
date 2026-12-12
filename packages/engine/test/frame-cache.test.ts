import { describe, expect, it } from 'vitest';
import { FrameCache } from '../src/media';

const frame = () => ({ closed: 0, close() { this.closed++; } });

describe('FrameCache', () => {
  it('evicts the least recently used frame and closes it', () => {
    const c = new FrameCache<ReturnType<typeof frame>>(2);
    const [a, b, d] = [frame(), frame(), frame()];
    c.set(1, a); c.set(2, b);
    c.get(1); // 1 is now fresher than 2
    c.set(3, d);
    expect([c.has(1), c.has(2), c.has(3)]).toEqual([true, false, true]);
    expect([a.closed, b.closed, d.closed]).toEqual([0, 1, 0]);
  });

  it('closes a frame that is replaced under the same key, but not when re-set with itself', () => {
    const c = new FrameCache<ReturnType<typeof frame>>(2);
    const [a, b] = [frame(), frame()];
    c.set(1, a); c.set(1, a);
    expect(a.closed).toBe(0);
    c.set(1, b);
    expect([a.closed, b.closed, c.size]).toEqual([1, 0, 1]);
  });

  it('clear closes everything', () => {
    const c = new FrameCache<ReturnType<typeof frame>>(3);
    const fs = [frame(), frame(), frame()];
    fs.forEach((f, i) => c.set(i, f));
    c.clear();
    expect(fs.map((f) => f.closed)).toEqual([1, 1, 1]);
    expect(c.size).toBe(0);
  });

  it('rejects a capacity below 1', () => {
    expect(() => new FrameCache(0)).toThrow(RangeError);
  });
});
