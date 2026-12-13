import type { Us } from './time';
import type { ChromaKey, Clip, EffectName, Id, Project, TextStyle, Transform } from './types';

export type Layer =
  | { kind: 'video'; clipId: Id; mediaId: Id; /** Time inside the source media. */ sourceTime: Us; transform: Transform; chroma: ChromaKey | null }
  | { kind: 'text'; clipId: Id; text: string; style: TextStyle; transform: Transform }
  /** Applies to every layer before it in the list. progress runs 0..1 across the clip. */
  | { kind: 'effect'; clipId: Id; effect: EffectName; intensity: number; progress: number };

export interface FramePlan {
  time: Us;
  width: number;
  height: number;
  /** Bottom to top. */
  layers: Layer[];
}

export const clipEnd = (c: Clip): Us => c.start + c.duration;

/** Total length of the project: the end of the last clip on any track. */
export function projectDuration(p: Project): Us {
  let max = 0;
  for (const t of p.tracks) for (const c of t.clips) max = Math.max(max, clipEnd(c));
  return max;
}

/**
 * What the picture looks like at time t, as data. Both the live preview and the exporter
 * render this same plan, so what you see is what you export.
 */
export function planFrame(p: Project, t: Us): FramePlan {
  const layers: Layer[] = [];
  for (const track of p.tracks) {
    if (track.hidden) continue;
    const c = track.clips.find((x) => x.start <= t && t < clipEnd(x));
    if (!c) continue;
    switch (c.kind) {
      case 'video':
        layers.push({ kind: 'video', clipId: c.id, mediaId: c.mediaId, sourceTime: Math.round(c.sourceStart + (t - c.start) * c.speed), transform: c.transform, chroma: c.chroma ?? null });
        break;
      case 'text':
        layers.push({ kind: 'text', clipId: c.id, text: c.text, style: c.style, transform: c.transform });
        break;
      case 'effect':
        layers.push({ kind: 'effect', clipId: c.id, effect: c.effect, intensity: c.intensity, progress: (t - c.start) / c.duration });
        break;
      case 'audio':
        break; // audio is planned separately
    }
  }
  return { time: t, width: p.settings.width, height: p.settings.height, layers };
}
