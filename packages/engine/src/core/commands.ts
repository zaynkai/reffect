import { keepSizesOnResize } from './canvas';
import { effectProblem, MAX_EFFECTS_PER_CLIP, paramsProblem } from './effect-check';
import { fail, ok, type Result } from './errors';
import type {
  Clip, EffectInstance, TrackColor, EffectName, Id, MediaRef, ParamValue, Project, Settings, TextStyle, Track, TrackKind, Transform,
} from './types';
import type { Us } from './time';

export interface ClipPatch {
  speed?: number;
  volume?: number;
  transform?: Partial<Transform>;
  text?: string;
  style?: Partial<TextStyle>;
  effect?: EffectName;
  intensity?: number;
  muted?: boolean;
  fadeIn?: Us;
  fadeOut?: Us;
}

/**
 * Every edit is a command. Commands carry all ids they need, so applying one is a pure,
 * deterministic function of (project, command).
 */
export type Command =
  | { type: 'renameProject'; name: string }
  | { type: 'setSettings'; settings: Partial<Settings> }
  | { type: 'addMedia'; media: MediaRef }
  | { type: 'removeMedia'; mediaId: Id }
  | { type: 'addTrack'; trackId: Id; kind: TrackKind; index?: number }
  | { type: 'removeTrack'; trackId: Id }
  | { type: 'renameTrack'; trackId: Id; name: string }
  | { type: 'setTrackColor'; trackId: Id; color: TrackColor | null }
  | { type: 'setTrackMuted'; trackId: Id; muted: boolean }
  /** Layer order: index 0 is the bottom layer, the last index is drawn on top. */
  | { type: 'moveTrack'; trackId: Id; index: number }
  | { type: 'addClip'; trackId: Id; clip: Clip }
  | { type: 'removeClip'; clipId: Id }
  | { type: 'moveClip'; clipId: Id; start: Us; trackId?: Id }
  | { type: 'trimClip'; clipId: Id; edge: 'start' | 'end'; to: Us }
  | { type: 'splitClip'; clipId: Id; at: Us; newClipId: Id }
  | { type: 'updateClip'; clipId: Id; patch: ClipPatch }
  /** Effects live on video and text clips and run in list order. `index` defaults to the end. */
  | { type: 'addEffect'; clipId: Id; effect: EffectInstance; index?: number }
  | { type: 'removeEffect'; clipId: Id; effectId: Id }
  /** `params` is merged into the existing settings. */
  | { type: 'updateEffect'; clipId: Id; effectId: Id; patch: { enabled?: boolean; params?: Record<string, ParamValue> } }
  | { type: 'moveEffect'; clipId: Id; effectId: Id; index: number };

const end = (c: Clip): Us => c.start + c.duration;
const isInt = (n: number) => Number.isSafeInteger(n);
const hasMedia = (c: Clip): c is Extract<Clip, { mediaId: Id }> => c.kind === 'video' || c.kind === 'audio';

function locate(p: Project, clipId: Id): { track: Track; trackIndex: number; clip: Clip } | null {
  for (let trackIndex = 0; trackIndex < p.tracks.length; trackIndex++) {
    const track = p.tracks[trackIndex]!;
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, trackIndex, clip };
  }
  return null;
}

function overlaps(track: Track, candidate: Clip, ignoreId?: Id): Clip | undefined {
  return track.clips.find((c) => c.id !== ignoreId && c.start < end(candidate) && candidate.start < end(c));
}

function withTrack(p: Project, index: number, track: Track): Project {
  const tracks = p.tracks.slice();
  tracks[index] = track;
  return { ...p, tracks };
}

const sorted = (clips: Clip[]) => clips.slice().sort((a, b) => a.start - b.start);

/** Checks a clip against its media: the source range must exist. */
function checkSourceRange(p: Project, c: Clip): Result<true> {
  if (!hasMedia(c)) return ok(true);
  const media = p.media[c.mediaId];
  if (!media) return fail('not-found', `media "${c.mediaId}" is not in the project`);
  if (media.durationUs !== null) {
    if (c.sourceStart < 0) return fail('beyond-media', 'clip would start before the beginning of its media');
    if (c.sourceStart + c.duration * c.speed > media.durationUs + 1) {
      return fail('beyond-media', 'clip would run past the end of its media');
    }
  }
  return ok(true);
}

function checkClipShape(c: Clip): Result<true> {
  if (!isInt(c.start) || !isInt(c.duration)) return fail('invalid-argument', 'times must be integer microseconds');
  if (c.start < 0) return fail('invalid-argument', 'start must be >= 0');
  if (c.duration <= 0) return fail('invalid-argument', 'duration must be > 0');
  if (hasMedia(c) && !(c.speed > 0)) return fail('invalid-argument', 'speed must be > 0');
  return ok(true);
}

export function applyCommand(p: Project, cmd: Command): Result<Project> {
  switch (cmd.type) {
    case 'renameProject': {
      const name = cmd.name.trim();
      if (!name) return fail('invalid-argument', 'name must not be empty');
      return ok({ ...p, name });
    }

    case 'setSettings': {
      const s = { ...p.settings, ...cmd.settings };
      if (!(s.width > 0 && s.height > 0 && s.fps > 0)) return fail('invalid-argument', 'width, height and fps must be > 0');
      if (!Number.isInteger(s.width) || !Number.isInteger(s.height) || s.width > 7680 || s.height > 7680) return fail('invalid-argument', 'width and height must be whole pixels, at most 7680');
      if (s.fps > 120) return fail('invalid-argument', 'fps must be at most 120');
      return ok({ ...keepSizesOnResize(p, p.settings, s), settings: s });
    }

    case 'addMedia': {
      if (p.media[cmd.media.id]) return fail('duplicate-id', `media "${cmd.media.id}" already exists`);
      return ok({ ...p, media: { ...p.media, [cmd.media.id]: cmd.media } });
    }

    case 'removeMedia': {
      if (!p.media[cmd.mediaId]) return fail('not-found', `media "${cmd.mediaId}" not found`);
      const used = p.tracks.some((t) => t.clips.some((c) => hasMedia(c) && c.mediaId === cmd.mediaId));
      if (used) return fail('media-in-use', 'remove the clips that use this media first');
      const { [cmd.mediaId]: _removed, ...rest } = p.media;
      return ok({ ...p, media: rest });
    }

    case 'addTrack': {
      if (p.tracks.some((t) => t.id === cmd.trackId)) return fail('duplicate-id', `track "${cmd.trackId}" already exists`);
      const track: Track = { id: cmd.trackId, kind: cmd.kind, clips: [], muted: false, hidden: false };
      const tracks = p.tracks.slice();
      const at = cmd.index === undefined ? tracks.length : Math.min(Math.max(cmd.index, 0), tracks.length);
      tracks.splice(at, 0, track);
      return ok({ ...p, tracks });
    }

    case 'removeTrack': {
      if (!p.tracks.some((t) => t.id === cmd.trackId)) return fail('not-found', `track "${cmd.trackId}" not found`);
      return ok({ ...p, tracks: p.tracks.filter((t) => t.id !== cmd.trackId) });
    }

    case 'renameTrack': {
      const i = p.tracks.findIndex((t) => t.id === cmd.trackId);
      if (i < 0) return fail('not-found', `track "${cmd.trackId}" not found`);
      const name = cmd.name.trim();
      if (name.length > 40) return fail('invalid-argument', 'a track name is at most 40 characters');
      const { name: _previous, ...rest } = p.tracks[i]!;
      return ok(withTrack(p, i, name ? { ...rest, name } : rest)); // an empty name goes back to the default
    }

    case 'setTrackColor': {
      const i = p.tracks.findIndex((t) => t.id === cmd.trackId);
      if (i < 0) return fail('not-found', `track "${cmd.trackId}" not found`);
      if (cmd.color !== null && !['cyan', 'amber', 'crimson'].includes(cmd.color)) return fail('invalid-argument', 'unknown track colour');
      const { color: _previous, ...rest } = p.tracks[i]!;
      return ok(withTrack(p, i, cmd.color ? { ...rest, color: cmd.color } : rest));
    }

    case 'setTrackMuted': {
      const i = p.tracks.findIndex((t) => t.id === cmd.trackId);
      if (i < 0) return fail('not-found', `track "${cmd.trackId}" not found`);
      return ok(withTrack(p, i, { ...p.tracks[i]!, muted: cmd.muted }));
    }

    case 'moveTrack': {
      const from = p.tracks.findIndex((t) => t.id === cmd.trackId);
      if (from < 0) return fail('not-found', `track "${cmd.trackId}" not found`);
      const tracks = p.tracks.slice();
      const [moved] = tracks.splice(from, 1);
      tracks.splice(Math.min(Math.max(cmd.index, 0), tracks.length), 0, moved!);
      return ok({ ...p, tracks });
    }

    case 'addClip': {
      const idx = p.tracks.findIndex((t) => t.id === cmd.trackId);
      if (idx < 0) return fail('not-found', `track "${cmd.trackId}" not found`);
      const track = p.tracks[idx]!;
      if (track.kind !== cmd.clip.kind) return fail('kind-mismatch', `a ${cmd.clip.kind} clip cannot go on a ${track.kind} track`);
      if (locate(p, cmd.clip.id)) return fail('duplicate-id', `clip "${cmd.clip.id}" already exists`);
      const shape = checkClipShape(cmd.clip); if (!shape.ok) return shape;
      const src = checkSourceRange(p, cmd.clip); if (!src.ok) return src;
      if (overlaps(track, cmd.clip)) return fail('overlap', 'another clip already occupies that time on this track');
      return ok(withTrack(p, idx, { ...track, clips: sorted([...track.clips, cmd.clip]) }));
    }

    case 'removeClip': {
      const f = locate(p, cmd.clipId);
      if (!f) return fail('not-found', `clip "${cmd.clipId}" not found`);
      return ok(withTrack(p, f.trackIndex, { ...f.track, clips: f.track.clips.filter((c) => c.id !== cmd.clipId) }));
    }

    case 'moveClip': {
      const f = locate(p, cmd.clipId);
      if (!f) return fail('not-found', `clip "${cmd.clipId}" not found`);
      if (!isInt(cmd.start) || cmd.start < 0) return fail('invalid-argument', 'start must be an integer >= 0');
      const targetIndex = cmd.trackId === undefined ? f.trackIndex : p.tracks.findIndex((t) => t.id === cmd.trackId);
      if (targetIndex < 0) return fail('not-found', `track "${cmd.trackId}" not found`);
      const target = p.tracks[targetIndex]!;
      if (target.kind !== f.clip.kind) return fail('kind-mismatch', `a ${f.clip.kind} clip cannot go on a ${target.kind} track`);
      const moved = { ...f.clip, start: cmd.start } as Clip;
      if (overlaps(target, moved, moved.id)) return fail('overlap', 'another clip already occupies that time on this track');
      let next = p;
      if (targetIndex === f.trackIndex) {
        next = withTrack(next, targetIndex, { ...target, clips: sorted(target.clips.map((c) => (c.id === moved.id ? moved : c))) });
      } else {
        next = withTrack(next, f.trackIndex, { ...f.track, clips: f.track.clips.filter((c) => c.id !== moved.id) });
        next = withTrack(next, targetIndex, { ...target, clips: sorted([...target.clips, moved]) });
      }
      return ok(next);
    }

    case 'trimClip': {
      const f = locate(p, cmd.clipId);
      if (!f) return fail('not-found', `clip "${cmd.clipId}" not found`);
      if (!isInt(cmd.to) || cmd.to < 0) return fail('invalid-argument', 'to must be an integer >= 0');
      const c = f.clip;
      let trimmed: Clip;
      if (cmd.edge === 'end') {
        if (cmd.to <= c.start) return fail('invalid-argument', 'the end must come after the start');
        trimmed = { ...c, duration: cmd.to - c.start };
      } else {
        if (cmd.to >= end(c)) return fail('invalid-argument', 'the start must come before the end');
        const delta = cmd.to - c.start; // positive trims in, negative extends out
        trimmed = { ...c, start: cmd.to, duration: c.duration - delta };
        if (hasMedia(c)) (trimmed as typeof c).sourceStart = Math.round(c.sourceStart + delta * c.speed);
      }
      const src = checkSourceRange(p, trimmed); if (!src.ok) return src;
      if (overlaps(f.track, trimmed, trimmed.id)) return fail('overlap', 'trim would overlap a neighbouring clip');
      return ok(withTrack(p, f.trackIndex, { ...f.track, clips: sorted(f.track.clips.map((x) => (x.id === trimmed.id ? trimmed : x))) }));
    }

    case 'splitClip': {
      const f = locate(p, cmd.clipId);
      if (!f) return fail('not-found', `clip "${cmd.clipId}" not found`);
      if (locate(p, cmd.newClipId)) return fail('duplicate-id', `clip "${cmd.newClipId}" already exists`);
      const c = f.clip;
      if (!isInt(cmd.at) || cmd.at <= c.start || cmd.at >= end(c)) return fail('invalid-argument', 'the split point must be inside the clip');
      const left = { ...c, duration: cmd.at - c.start } as Clip;
      const right = { ...c, id: cmd.newClipId, start: cmd.at, duration: end(c) - cmd.at } as Clip;
      // A cut is not a fade: the first half keeps its fade-in, the second its fade-out, and the new edges are clean.
      if (hasMedia(c)) { delete (left as { fadeOut?: Us }).fadeOut; delete (right as { fadeIn?: Us }).fadeIn; }
      if (hasMedia(c)) (right as typeof c).sourceStart = Math.round(c.sourceStart + (cmd.at - c.start) * c.speed);
      return ok(withTrack(p, f.trackIndex, { ...f.track, clips: sorted(f.track.clips.flatMap((x) => (x.id === c.id ? [left, right] : [x]))) }));
    }

    case 'updateClip': {
      const f = locate(p, cmd.clipId);
      if (!f) return fail('not-found', `clip "${cmd.clipId}" not found`);
      const c = f.clip;
      const { speed, volume, transform, text, style, effect, intensity, muted, fadeIn, fadeOut } = cmd.patch;
      let next: Clip = c;
      const bad = (what: string) => fail('invalid-argument', `${what} does not apply to a ${c.kind} clip`);
      if (speed !== undefined) {
        if (c.kind !== 'video' && c.kind !== 'audio') return bad('speed');
        if (!(speed > 0)) return fail('invalid-argument', 'speed must be > 0');
        next = { ...next, speed } as Clip;
      }
      if (volume !== undefined) {
        if (c.kind !== 'video' && c.kind !== 'audio') return bad('volume');
        if (!(volume >= 0)) return fail('invalid-argument', 'volume must be >= 0');
        next = { ...next, volume } as Clip;
      }
      if (transform !== undefined) {
        if (c.kind !== 'video' && c.kind !== 'text') return bad('transform');
        next = { ...next, transform: { ...(next as { transform: Transform }).transform, ...transform } } as Clip;
      }
      if (muted !== undefined) {
        if (c.kind !== 'video' && c.kind !== 'audio') return bad('muted');
        next = { ...next, muted } as Clip;
      }
      if (fadeIn !== undefined || fadeOut !== undefined) {
        if (c.kind !== 'video' && c.kind !== 'audio') return bad('fade');
        const fi = fadeIn ?? c.fadeIn ?? 0;
        const fo = fadeOut ?? c.fadeOut ?? 0;
        if (!isInt(fi) || !isInt(fo) || fi < 0 || fo < 0) return fail('invalid-argument', 'a fade must be a whole, non-negative length');
        if (fi + fo > c.duration) return fail('invalid-argument', 'the two fades are longer than the clip');
        next = { ...next, fadeIn: fi, fadeOut: fo } as Clip;
      }
      if (text !== undefined) { if (c.kind !== 'text') return bad('text'); next = { ...next, text } as Clip; }
      if (style !== undefined) {
        if (c.kind !== 'text') return bad('style');
        const hex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
        if (style.size !== undefined && !(style.size > 0 && style.size <= 1)) return fail('invalid-argument', 'text size must be within 0..1 of the frame height');
        if (style.weight !== undefined && !(style.weight >= 100 && style.weight <= 900)) return fail('invalid-argument', 'font weight must be 100..900');
        if (style.shadow) {
          const sh = style.shadow;
          if (!hex(sh.color)) return fail('invalid-argument', 'shadow color must be #RRGGBB');
          if (!(sh.opacity >= 0 && sh.opacity <= 1) || !(sh.blur >= 0 && sh.blur <= 0.2) || Math.abs(sh.x) > 0.2 || Math.abs(sh.y) > 0.2) return fail('invalid-argument', 'shadow values are out of range');
        }
        if (style.stroke) {
          if (!hex(style.stroke.color)) return fail('invalid-argument', 'outline color must be #RRGGBB');
          if (!(style.stroke.width >= 0 && style.stroke.width <= 0.1)) return fail('invalid-argument', 'outline width is out of range');
        }
        next = { ...next, style: { ...(next as { style: TextStyle }).style, ...style } } as Clip;
      }
      if (effect !== undefined) { if (c.kind !== 'effect') return bad('effect'); next = { ...next, effect } as Clip; }
      if (intensity !== undefined) { if (c.kind !== 'effect') return bad('intensity'); next = { ...next, intensity } as Clip; }
      const src = checkSourceRange(p, next); if (!src.ok) return src; // a slower speed may run past the media
      return ok(withTrack(p, f.trackIndex, { ...f.track, clips: f.track.clips.map((x) => (x.id === c.id ? next : x)) }));
    }
    case 'addEffect': {
      const t = effectTarget(p, cmd.clipId);
      if (!t.ok) return t;
      const list = t.value.clip.effects ?? [];
      const bad = effectProblem(cmd.effect);
      if (bad) return fail('invalid-argument', bad);
      if (list.some((e) => e.id === cmd.effect.id)) return fail('duplicate-id', `effect id "${cmd.effect.id}" is already on this clip`);
      if (list.length >= MAX_EFFECTS_PER_CLIP) return fail('invalid-argument', `a clip can have at most ${MAX_EFFECTS_PER_CLIP} effects`);
      const at = cmd.index ?? list.length;
      if (!isInt(at) || at < 0 || at > list.length) return fail('invalid-argument', 'effect index is out of range');
      return ok(withEffects(p, t.value, [...list.slice(0, at), cmd.effect, ...list.slice(at)]));
    }
    case 'removeEffect': {
      const t = effectTarget(p, cmd.clipId);
      if (!t.ok) return t;
      const list = t.value.clip.effects ?? [];
      if (!list.some((e) => e.id === cmd.effectId)) return fail('not-found', `effect "${cmd.effectId}" not found on this clip`);
      return ok(withEffects(p, t.value, list.filter((e) => e.id !== cmd.effectId)));
    }
    case 'updateEffect': {
      const t = effectTarget(p, cmd.clipId);
      if (!t.ok) return t;
      const list = t.value.clip.effects ?? [];
      const cur = list.find((e) => e.id === cmd.effectId);
      if (!cur) return fail('not-found', `effect "${cmd.effectId}" not found on this clip`);
      const { enabled, params } = cmd.patch;
      if (enabled !== undefined && typeof enabled !== 'boolean') return fail('invalid-argument', 'enabled must be true or false');
      if (params !== undefined) {
        const bad = paramsProblem(params);
        if (bad) return fail('invalid-argument', bad);
      }
      const next: EffectInstance = { ...cur, enabled: enabled ?? cur.enabled, params: params ? { ...cur.params, ...params } : cur.params };
      return ok(withEffects(p, t.value, list.map((e) => (e.id === cur.id ? next : e))));
    }
    case 'moveEffect': {
      const t = effectTarget(p, cmd.clipId);
      if (!t.ok) return t;
      const list = t.value.clip.effects ?? [];
      const from = list.findIndex((e) => e.id === cmd.effectId);
      if (from < 0) return fail('not-found', `effect "${cmd.effectId}" not found on this clip`);
      if (!isInt(cmd.index) || cmd.index < 0 || cmd.index >= list.length) return fail('invalid-argument', 'effect index is out of range');
      const next = list.slice();
      const [moved] = next.splice(from, 1);
      next.splice(cmd.index, 0, moved!);
      return ok(withEffects(p, t.value, next));
    }
  }
}

type EffectTarget = { track: Track; trackIndex: number; clip: Extract<Clip, { kind: 'video' | 'text' }> };

/** The clip an effect command acts on: effects exist on video and text clips only. */
function effectTarget(p: Project, clipId: Id): Result<EffectTarget> {
  const f = locate(p, clipId);
  if (!f) return fail('not-found', `clip "${clipId}" not found`);
  if (f.clip.kind !== 'video' && f.clip.kind !== 'text') return fail('invalid-argument', `effects do not apply to a ${f.clip.kind} clip`);
  return ok({ track: f.track, trackIndex: f.trackIndex, clip: f.clip });
}

function withEffects(p: Project, t: EffectTarget, effects: EffectInstance[]): Project {
  const next = { ...t.clip, effects } as Clip;
  return withTrack(p, t.trackIndex, { ...t.track, clips: t.track.clips.map((x) => (x.id === next.id ? next : x)) });
}
