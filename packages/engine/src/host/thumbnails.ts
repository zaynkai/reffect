import type { Us } from '../core/time';
import { displaySize, type DemuxedVideo } from '../media';
import type { PictureFrame } from './picture';
import { decodeStream } from './stream';

export interface Thumbnail {
  /** The time this thumbnail represents. */
  timeUs: Us;
  blob: Blob;
  width: number;
  height: number;
}

export interface ThumbnailOptions {
  /** Spacing between thumbnails. Default 1 second. */
  everyUs?: Us;
  /** Output width in pixels (height follows the aspect ratio). Default 160. */
  width?: number;
  /** JPEG by default: every browser can encode it. */
  type?: 'image/jpeg' | 'image/webp' | 'image/png';
  quality?: number;
  signal?: AbortSignal;
}

/** One small image per interval, for the timeline strip. One sequential pass over the video. */
export async function generateThumbnails(video: DemuxedVideo, options: ThumbnailOptions = {}): Promise<Thumbnail[]> {
  const every = options.everyUs ?? 1_000_000;
  const shown = displaySize(video.info);
  const width = options.width ?? 160;
  const height = Math.max(1, Math.round((width * shown.height) / shown.width));
  const targets: Us[] = [];
  for (let t = 0; t < video.info.durationUs; t += every) targets.push(t);

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');

  const out: Thumbnail[] = [];
  let next = 0;
  const emit = async (frame: PictureFrame, timeUs: Us) => {
    drawUpright(ctx, frame, width, height, video.info.rotation);
    const blob = await canvas.convertToBlob({ type: options.type ?? 'image/jpeg', quality: options.quality ?? 0.7 });
    out.push({ timeUs, blob, width, height });
  };

  let prev: PictureFrame | null = null;
  try {
    for await (const frame of decodeStream(video)) {
      if (options.signal?.aborted) { frame.close(); break; }
      // every target before this frame's time shows the previous frame (the one on screen at that time)
      while (prev && next < targets.length && targets[next]! < frame.timestamp) await emit(prev, targets[next++]!);
      prev?.close();
      prev = frame;
    }
    while (prev && next < targets.length && !options.signal?.aborted) await emit(prev, targets[next++]!);
  } finally {
    prev?.close();
  }
  return out;
}

/**
 * Draws a decoded frame turned upright by `rotation` clockwise degrees, centred in the canvas. By default it fills the
 * canvas (cover). With `box` it is drawn at exactly that size (in canvas units) and may extend past the canvas edges;
 * give a box with the picture's own proportions to avoid any stretching.
 */
export function drawUpright(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  frame: PictureFrame,
  width: number,
  height: number,
  rotation: 0 | 90 | 180 | 270,
  options: { clear?: boolean; box?: { w: number } } = {},
): void {
  const fw = frame.displayWidth;
  const fh = frame.displayHeight;
  const quarter = rotation === 90 || rotation === 270;
  const sw = quarter ? fh : fw; // size of the picture after rotation
  const sh = quarter ? fw : fh;
  const scale = options.box ? options.box.w / sw : Math.max(width / sw, height / sh);
  ctx.save();
  if (options.clear !== false) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(frame, (-fw * scale) / 2, (-fh * scale) / 2, fw * scale, fh * scale);
  ctx.restore();
}
