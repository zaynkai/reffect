import { snapSpan, type Id, type SnapHit, type Us } from '@reffect/engine';
import { useStudio } from '../_state/studio';

/**
 * Pulls a span of the timeline onto the nearest line the person asked to snap to: clip edges on every track, the
 * playhead, whole seconds. `offsets` are the points of the span that may catch (see snapSpan); `ignore` are the clips
 * being dragged, which must not snap to themselves. Null when snapping is off or nothing is close enough.
 */
export function trySnap(start: Us, offsets: readonly Us[], ignore: readonly Id[], pxPerSecond: number): SnapHit | null {
  const { snap, history, playhead } = useStudio.getState();
  if (!snap.enabled) return null;
  const targets: Us[] = [];
  if (snap.clips) {
    targets.push(0);
    for (const t of history.present.tracks) for (const c of t.clips) if (!ignore.includes(c.id)) targets.push(c.start, c.start + c.duration);
  }
  if (snap.playhead) targets.push(playhead);
  const range = Math.round((snap.strength / pxPerSecond) * 1e6);
  return snapSpan(start, offsets, targets, range, snap.grid ? 1_000_000 : undefined);
}
