import type { FramePlan, Id } from '@reffect/engine';
import { drawUpright, type VideoSource } from '@reffect/engine/host';

/**
 * Preview renderer, first version: video layers only, filled to the frame.
 * Transforms, text and effects arrive with the real renderer (engine milestone M3), which will
 * replace this function without changing the studio around it.
 *
 * It fetches every frame first and draws only then, so an abandoned render never leaves a
 * half-drawn or blank canvas behind.
 */
export async function renderPlan(
  ctx: CanvasRenderingContext2D,
  plan: FramePlan,
  sources: Record<Id, VideoSource>,
  isCurrent: () => boolean,
): Promise<void> {
  const fetched: { frame: VideoFrame; source: VideoSource }[] = [];
  for (const layer of plan.layers) {
    if (layer.kind !== 'video') continue;
    const source = sources[layer.mediaId];
    if (!source) continue;
    fetched.push({ frame: await source.frames.getFrame(layer.sourceTime), source }); // borrowed: draw now, never close
  }
  if (!isCurrent()) return; // a newer request replaced this one

  const { width, height } = ctx.canvas;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  for (const { frame, source } of fetched) drawUpright(ctx, frame, width, height, source.info.rotation, { clear: false });
}

/** m:ss.cc */
export function formatTime(us: number): string {
  const total = Math.max(0, us) / 1e6;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const cs = Math.floor((total * 100) % 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
