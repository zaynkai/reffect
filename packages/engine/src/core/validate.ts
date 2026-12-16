import { effectProblem } from './effect-check';
import type { Clip, Project } from './types';
import { SCHEMA_VERSION } from './types';

export interface Issue {
  path: string;
  message: string;
}

/** Structural checks for a project, whatever its origin (storage, import, migration). */
export function validateProject(p: Project): Issue[] {
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  if (p.schemaVersion !== SCHEMA_VERSION) add('schemaVersion', `expected ${SCHEMA_VERSION}`);
  const { width, height, fps } = p.settings;
  if (!(width > 0 && height > 0 && fps > 0)) add('settings', 'width, height and fps must be > 0');

  const trackIds = new Set<string>();
  const clipIds = new Set<string>();
  p.tracks.forEach((track, ti) => {
    const tp = `tracks[${ti}]`;
    if (trackIds.has(track.id)) add(tp, `duplicate track id "${track.id}"`);
    trackIds.add(track.id);
    let prev: Clip | undefined;
    track.clips.forEach((c, ci) => {
      const cp = `${tp}.clips[${ci}]`;
      if (clipIds.has(c.id)) add(cp, `duplicate clip id "${c.id}"`);
      clipIds.add(c.id);
      if (c.kind !== track.kind) add(cp, `a ${c.kind} clip on a ${track.kind} track`);
      if (!Number.isSafeInteger(c.start) || !Number.isSafeInteger(c.duration)) add(cp, 'times must be integer microseconds');
      if (c.start < 0 || c.duration <= 0) add(cp, 'start must be >= 0 and duration > 0');
      if (prev && c.start < prev.start + prev.duration) add(cp, 'overlaps or is out of order with the previous clip');
      if ((c.kind === 'video' || c.kind === 'audio')) {
        const m = p.media[c.mediaId];
        if (!m) add(cp, `unknown media "${c.mediaId}"`);
        if (!(c.speed > 0)) add(cp, 'speed must be > 0');
      }
      if ((c.kind === 'video' || c.kind === 'text') && c.effects) {
        const seen = new Set<string>();
        c.effects.forEach((e, ei) => {
          const msg = effectProblem(e);
          if (msg) add(`${cp}.effects[${ei}]`, msg);
          else if (seen.has(e.id)) add(`${cp}.effects[${ei}]`, `duplicate effect id "${e.id}"`);
          seen.add(e.id);
        });
      }
      prev = c;
    });
  });
  return issues;
}
