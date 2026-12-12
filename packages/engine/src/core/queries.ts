import type { Clip, Id, Project, Track } from './types';

export interface ClipLocation {
  track: Track;
  trackIndex: number;
  clip: Clip;
}

export function findClip(p: Project, clipId: Id): ClipLocation | undefined {
  for (let trackIndex = 0; trackIndex < p.tracks.length; trackIndex++) {
    const track = p.tracks[trackIndex]!;
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, trackIndex, clip };
  }
  return undefined;
}
