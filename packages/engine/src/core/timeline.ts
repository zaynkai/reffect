import type { Us } from './time';
import type { Clip, EffectInstance, EffectName, Id, Project, TextStyle, Transform } from './types';

export type Layer =
  | { kind: 'video'; clipId: Id; mediaId: Id; /** Time inside the source media. */ sourceTime: Us; transform: Transform; /** Enabled effects, in order. */ effects: EffectInstance[] }
  | { kind: 'text'; clipId: Id; text: string; style: TextStyle; transform: Transform; effects: EffectInstance[] }
  /** Applies to every layer before it in the list. progress runs 0..1 across the clip. */
  | { kind: 'effect'; clipId: Id; effect: EffectName; intensity: number; progress: number };

export interface FramePlan {
  time: Us;
  width: number;
  height: number;
  /** Bottom to top. */
  layers: Layer[];
}

const enabled = (list: EffectInstance[] | undefined): EffectInstance[] => (list ? list.filter((e) => e.enabled) : []);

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
        layers.push({ kind: 'video', clipId: c.id, mediaId: c.mediaId, sourceTime: Math.round(c.sourceStart + (t - c.start) * c.speed), transform: c.transform, effects: enabled(c.effects) });
        break;
      case 'text':
        layers.push({ kind: 'text', clipId: c.id, text: c.text, style: c.style, transform: c.transform, effects: enabled(c.effects) });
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

/** One stretch of sound to play: where it sits on the timeline, where it comes from in the media, and how loud. */
export interface AudioSegment {
  clipId: Id;
  mediaId: Id;
  start: Us;
  duration: Us;
  /** Time inside the source media at `start`. */
  sourceStart: Us;
  speed: number;
  /** Final volume, 0 and up: the clip's volume, or 0 when it is muted. */
  gain: number;
  fadeIn: Us;
  fadeOut: Us;
}

/**
 * Everything that makes sound, as data, sorted by start. The live player and the exporter both
 * schedule this same list. Video clips count when their media has an audio track; a muted track
 * or clip, and a clip at zero volume, make none.
 */
export function planAudio(p: Project): AudioSegment[] {
  const out: AudioSegment[] = [];
  for (const track of p.tracks) {
    if (track.muted) continue;
    for (const c of track.clips) {
      if (c.kind !== 'video' && c.kind !== 'audio') continue;
      const media = p.media[c.mediaId];
      if (!media || !media.hasAudio || media.kind === 'image') continue;
      const gain = c.muted ? 0 : c.volume;
      if (!(gain > 0)) continue;
      const fadeIn = Math.min(c.fadeIn ?? 0, c.duration);
      const fadeOut = Math.min(c.fadeOut ?? 0, c.duration - fadeIn);
      out.push({ clipId: c.id, mediaId: c.mediaId, start: c.start, duration: c.duration, sourceStart: c.sourceStart, speed: c.speed, gain, fadeIn, fadeOut });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
