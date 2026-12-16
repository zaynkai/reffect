import type { Us } from './time';

export const SCHEMA_VERSION = 2 as const;

export type Id = string;

export interface Transform {
  /** Offset from the center, as a fraction of the frame width / height. */
  x: number;
  y: number;
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
  opacity: number;
}

export interface TextStyle {
  fontFamily: string;
  /** Font size as a fraction of the frame height, so it is resolution independent. */
  size: number;
  weight: number;
  color: string;
  align: 'start' | 'center' | 'end';
  background: string | null;
  italic?: boolean;
  /** Offsets and blur are fractions of the frame height, like `size`. Absent or null: no shadow. */
  shadow?: { color: string; opacity: number; blur: number; x: number; y: number } | null;
  /** Width is a fraction of the frame height. Absent or null: no outline. */
  stroke?: { color: string; width: number } | null;
}

/** A value one effect parameter can hold. Definitions say which kind, and the range, of each. */
export type ParamValue = number | string | boolean;

/**
 * One effect on a clip. The project stores only which effect and its settings; what the effect is (its
 * parameters, ranges, how it draws) comes from a definition looked up by `effect`, so definitions can ship
 * separately from the project. Effects run in list order. A definition that cannot be found is skipped when
 * drawing, and the instance is kept so the project survives until it can be found again.
 */
export interface EffectInstance {
  /** Unique within its clip. */
  id: Id;
  /** The definition's id, for example "reffect.blur". */
  effect: string;
  /** Off keeps the settings but draws without it. */
  enabled: boolean;
  /** The definition version these settings were made for. */
  version?: string;
  params: Record<string, ParamValue>;
}

export type EffectName = 'zoom-in' | 'rgb-split' | 'shake' | 'flash' | 'fade';

interface ClipBase {
  id: Id;
  /** Position on the timeline. */
  start: Us;
  /** Length on the timeline. A clip occupies [start, start + duration). */
  duration: Us;
}

export interface VideoClip extends ClipBase {
  kind: 'video';
  mediaId: Id;
  /** Where in the source media this clip begins. Ignored for images. */
  sourceStart: Us;
  /** 1 = normal. The clip consumes duration * speed of source time. */
  speed: number;
  volume: number;
  transform: Transform;
  /** Absent or empty: the picture is used as it is. */
  effects?: EffectInstance[];
  /** Silenced without forgetting the volume, so un-muting brings it back. */
  muted?: boolean;
  /** The volume rises over this long at the start, and falls over this long at the end. */
  fadeIn?: Us;
  fadeOut?: Us;
}

export interface AudioClip extends ClipBase {
  kind: 'audio';
  mediaId: Id;
  sourceStart: Us;
  speed: number;
  volume: number;
  /** Silenced without forgetting the volume, so un-muting brings it back. */
  muted?: boolean;
  /** The volume rises over this long at the start, and falls over this long at the end. */
  fadeIn?: Us;
  fadeOut?: Us;
}

export interface TextClip extends ClipBase {
  kind: 'text';
  text: string;
  style: TextStyle;
  transform: Transform;
  effects?: EffectInstance[];
}

/** Applies to the composite of every track below it (an adjustment layer). */
export interface EffectClip extends ClipBase {
  kind: 'effect';
  effect: EffectName;
  intensity: number;
}

export type Clip = VideoClip | AudioClip | TextClip | EffectClip;
export type TrackKind = Clip['kind'];

/** The three colours of the logo; a track tints its clips with one. */
export type TrackColor = 'cyan' | 'amber' | 'crimson';

export interface Track {
  id: Id;
  kind: TrackKind;
  color?: TrackColor;
  /** What the person called it. Absent: the studio shows a default such as "Video 1". */
  name?: string;
  /** Sorted by start, never overlapping. */
  clips: Clip[];
  muted: boolean;
  hidden: boolean;
}

export interface MediaRef {
  id: Id;
  kind: 'video' | 'audio' | 'image';
  name: string;
  /** null for images. */
  durationUs: Us | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
}

export interface Settings {
  width: number;
  height: number;
  fps: number;
}

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  id: Id;
  name: string;
  settings: Settings;
  media: Record<Id, MediaRef>;
  /** Index 0 is the bottom layer. */
  tracks: Track[];
}

export const IDENTITY_TRANSFORM: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontFamily: 'Readex Pro',
  size: 0.05,
  weight: 600,
  color: '#FFFFFF',
  align: 'center',
  background: null,
};
