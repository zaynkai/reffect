/** Anything that holds decoder memory and must be released. VideoFrame fits. */
export interface Closable {
  close(): void;
}

/**
 * Small LRU cache that owns its frames: an evicted, replaced or cleared frame is closed.
 * Keep it small: an open VideoFrame pins decoder memory.
 */
export class FrameCache<F extends Closable> {
  private readonly map = new Map<number, F>();

  constructor(readonly capacity: number) {
    if (!(capacity >= 1)) throw new RangeError('capacity must be >= 1');
  }

  get size(): number {
    return this.map.size;
  }

  has(key: number): boolean {
    return this.map.has(key);
  }

  /** Returns the frame and marks it most recently used. The cache keeps ownership. */
  get(key: number): F | undefined {
    const frame = this.map.get(key);
    if (frame === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, frame);
    return frame;
  }

  set(key: number, frame: F): void {
    const old = this.map.get(key);
    if (old !== undefined && old !== frame) old.close();
    this.map.delete(key);
    this.map.set(key, frame);
    while (this.map.size > this.capacity) {
      const oldest = this.map.keys().next().value as number;
      this.map.get(oldest)!.close();
      this.map.delete(oldest);
    }
  }

  clear(): void {
    for (const frame of this.map.values()) frame.close();
    this.map.clear();
  }
}
