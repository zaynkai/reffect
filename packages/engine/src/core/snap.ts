import type { Us } from './time';

export interface SnapHit {
  /** The new start of the span. */
  start: Us;
  /** The line it caught on: a clip edge, the playhead or a grid line. */
  target: Us;
}

const nearestOn = (t: Us, step: Us): Us => Math.round(t / step) * step;

/**
 * Pulls a span onto the nearest line. `offsets` are the points of the span that may catch, measured from its start
 * (a clip being moved: [0, duration]; one edge being trimmed: [0]). `range` is how close counts, in the same unit as
 * the times. `grid` adds evenly spaced lines (every whole second, say). Returns null when nothing is close enough.
 */
export function snapSpan(start: Us, offsets: readonly Us[], targets: readonly Us[], range: Us, grid?: Us): SnapHit | null {
  let best: SnapHit | null = null;
  let bestDist = Infinity;
  const consider = (edge: Us, offset: Us, target: Us) => {
    const dist = Math.abs(edge - target);
    if (dist <= range && dist < bestDist) { bestDist = dist; best = { start: target - offset, target }; }
  };
  for (const offset of offsets) {
    const edge = start + offset;
    for (const target of targets) consider(edge, offset, target);
    if (grid && grid > 0) consider(edge, offset, nearestOn(edge, grid));
  }
  return best;
}
