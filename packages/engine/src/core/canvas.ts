import type { Clip, Project, Settings } from './types';

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** The scale at which a picture of this size just fits inside a frame without being stretched (the "Fit" size). */
export const containScale = (frameW: number, frameH: number, sourceW: number, sourceH: number): number => Math.min(frameW / sourceW, frameH / sourceH);

/**
 * Changes the canvas size without changing how big anything is: a clip keeps its distance from the centre in pixels,
 * text keeps its font size, outline and shadow in pixels. Nothing is stretched; to fill the new canvas the person
 * resizes the clip. A video's size needs no change: its scale is relative to its own pixels (1 = one video pixel
 * per canvas pixel), not to the canvas. Positions and text sizes are stored as fractions of the frame, so they are
 * what would otherwise grow or shrink with it.
 */
export function keepSizesOnResize(p: Project, from: Settings, to: Settings): Project {
  if (from.width === to.width && from.height === to.height) return p;
  const kx = from.width / to.width;
  const ky = from.height / to.height;
  const move = <T extends { x: number; y: number }>(t: T): T => ({ ...t, x: round(t.x * kx), y: round(t.y * ky) });

  const fix = (c: Clip): Clip => {
    if (c.kind === 'video') return { ...c, transform: move(c.transform) };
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
