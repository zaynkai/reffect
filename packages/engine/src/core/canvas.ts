import type { Clip, Project, Settings } from './types';

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** How much a picture of this size is scaled to fit inside a frame without being stretched. */
export const containScale = (frameW: number, frameH: number, sourceW: number, sourceH: number): number => Math.min(frameW / sourceW, frameH / sourceH);

/**
 * Changes the canvas size without changing how big anything is: a clip keeps its size in pixels and its distance
 * from the centre in pixels, text keeps its font size, outline and shadow in pixels. Nothing is stretched; to fill
 * the new canvas the person resizes the clip. (Sizes are stored as fractions of the frame, so they would otherwise
 * grow or shrink with the canvas.)
 */
export function keepSizesOnResize(p: Project, from: Settings, to: Settings): Project {
  if (from.width === to.width && from.height === to.height) return p;
  const kx = from.width / to.width;
  const ky = from.height / to.height;
  const move = <T extends { x: number; y: number }>(t: T): T => ({ ...t, x: round(t.x * kx), y: round(t.y * ky) });

  const fix = (c: Clip): Clip => {
    if (c.kind === 'video') {
      const m = p.media[c.mediaId];
      const sizeFix = m?.width && m.height ? containScale(from.width, from.height, m.width, m.height) / containScale(to.width, to.height, m.width, m.height) : 1;
      return { ...c, transform: { ...move(c.transform), scale: round(c.transform.scale * sizeFix) } };
    }
    if (c.kind === 'text') {
      const s = c.style;
      return {
        ...c,
        transform: move(c.transform),
        style: {
          ...s,
          size: round(s.size * ky),
          ...(s.shadow ? { shadow: { ...s.shadow, blur: round(s.shadow.blur * ky), x: round(s.shadow.x * ky), y: round(s.shadow.y * ky) } } : {}),
          ...(s.stroke ? { stroke: { ...s.stroke, width: round(s.stroke.width * ky) } } : {}),
        },
      };
    }
    return c;
  };
  return { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map(fix) })) };
}
