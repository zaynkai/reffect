/** All engine times are integer microseconds, the unit WebCodecs uses for timestamps. */
export type Us = number;

export const US_PER_SECOND = 1_000_000;

export const seconds = (s: number): Us => Math.round(s * US_PER_SECOND);
export const toSeconds = (t: Us): number => t / US_PER_SECOND;

/** Nearest frame boundary for the given frame rate, as integer microseconds. */
export const snapToFrame = (t: Us, fps: number): Us => {
  const frame = US_PER_SECOND / fps;
  return Math.round(Math.round(t / frame) * frame);
};

/** Start time of frame `index` (0-based). */
export const frameTime = (index: number, fps: number): Us => Math.round((index * US_PER_SECOND) / fps);
