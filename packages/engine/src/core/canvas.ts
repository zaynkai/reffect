import type { Clip, Project, Settings } from './types';

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** The scale at which a picture of this size just fits inside a frame without being stretched (the "Fit" size). */
export const containScale = (frameW: number, frameH: number, sourceW: number, sourceH: number): number => Math.min(frameW / sourceW, frameH / sourceH);

/**
 * Changes the canvas size without changing how big anything is. Text keeps its font size, outline and shadow in
 * pixels, and a video's scale is relative to its own pixels (1 = one video pixel per canvas pixel), so no size ever
 * follows the canvas: nothing is stretched, and to fill a new canvas the person resizes the clip. Positions are
 * different: they stay where they are in the frame (a caption near the bottom stays near the bottom), so an element
 * never leaves the picture just because the canvas got shorter. Text sizes are stored as a fraction of the frame
 * height, which is what needs rewriting here.
 */
export function keepSizesOnResize(p: Project, from: Settings, to: Settings): Project {
  if (from.width === to.width && from.height === to.height) return p;
  const ky = from.height / to.height;

  const fix = (c: Clip): Clip => {
    if (c.kind === 'text') {
      const s = c.style;
      return {
        ...c,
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
