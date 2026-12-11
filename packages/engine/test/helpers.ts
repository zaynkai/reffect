import {
  applyCommand, createProject, IDENTITY_TRANSFORM, DEFAULT_TEXT_STYLE, seconds,
  type Clip, type Command, type MediaRef, type Project, type VideoClip,
} from '../src';

export const media = (id = 'm1', durationSec: number | null = 10, kind: MediaRef['kind'] = 'video'): MediaRef => ({
  id, kind, name: `${id}.mp4`, durationUs: durationSec === null ? null : seconds(durationSec), width: 1920, height: 1080, hasAudio: true,
});

export const vclip = (id: string, startSec: number, durSec: number, over: Partial<VideoClip> = {}): VideoClip => ({
  id, kind: 'video', mediaId: 'm1', start: seconds(startSec), duration: seconds(durSec),
  sourceStart: 0, speed: 1, volume: 1, transform: IDENTITY_TRANSFORM, ...over,
});

export const tclip = (id: string, startSec: number, durSec: number): Clip => ({
  id, kind: 'text', start: seconds(startSec), duration: seconds(durSec), text: 'hello',
  style: DEFAULT_TEXT_STYLE, transform: IDENTITY_TRANSFORM,
});

/** Applies commands in order and throws if one fails (for building fixtures). */
export function build(...cmds: Command[]): Project {
  let p = createProject({ id: 'p1', name: 'Test' });
  for (const c of cmds) {
    const r = applyCommand(p, c);
    if (!r.ok) throw new Error(`fixture failed on ${c.type}: ${r.error.message}`);
    p = r.value;
  }
  return p;
}

/** A project with one 10s media, one video track and one clip "a" at 0..4s. */
export const basic = () =>
  build(
    { type: 'addMedia', media: media() },
    { type: 'addTrack', trackId: 'v1', kind: 'video' },
    { type: 'addClip', trackId: 'v1', clip: vclip('a', 0, 4) },
  );
