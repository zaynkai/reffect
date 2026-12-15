import type { Us } from '../core/time';
import { buildSeekIndex, presentationAt, type DecoderPort, type DemuxedSample, type DemuxedVideo } from '../media';
import type { PictureFrame } from './picture';
import type { StreamOptions } from './stream';
import { drawUpright, type Thumbnail, type ThumbnailOptions } from './thumbnails';

const SEEK_TIMEOUT_MS = 8000;
const LOAD_TIMEOUT_MS = 15000;

/**
 * Frame sampler over an offscreen HTML5 <video>, for browsers or codecs WebCodecs cannot decode.
 * Slower than WebCodecs (one seek per frame), but the picture still renders. Pictures come out upright:
 * the video element applies the file's rotation, so no further rotation is needed.
 * All calls share one element, so they run one at a time.
 */
export class HtmlVideoSampler implements DecoderPort<PictureFrame> {
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  private constructor(private readonly video: HTMLVideoElement, private readonly url: string) {}

  static async open(data: ArrayBuffer | Uint8Array, mime = 'video/mp4'): Promise<HtmlVideoSampler> {
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('the video did not load in time')), LOAD_TIMEOUT_MS);
        video.addEventListener('loadeddata', () => { clearTimeout(timer); resolve(); }, { once: true });
        video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('this browser cannot play the video either')); }, { once: true });
        video.src = url;
      });
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
    return new HtmlVideoSampler(video, url);
  }

  /** Size of the picture as shown (the element already applied any rotation). */
  get size(): { width: number; height: number } {
    return { width: this.video.videoWidth, height: this.video.videoHeight };
  }

  /** The picture on screen at `timeUs`, tagged with `timestamp` (default: the time asked for). The caller closes it. */
  frameAt(timeUs: Us, timestamp: number = timeUs): Promise<PictureFrame> {
    const task = this.queue.then(() => this.capture(timeUs, timestamp));
    this.queue = task.catch(() => undefined);
    return task;
  }

  async decode(samples: readonly DemuxedSample[], keep: (timestampUs: Us) => boolean): Promise<PictureFrame[]> {
    const out: PictureFrame[] = [];
    try {
      for (const s of samples) {
        if (keep(s.cts)) out.push(await this.frameAt(s.cts + s.duration / 2, s.cts)); // the middle of the frame is never on a neighbour
      }
    } catch (e) {
      for (const f of out) f.close();
      throw e;
    }
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.video.removeAttribute('src');
    this.video.load();
    URL.revokeObjectURL(this.url);
  }

  private async capture(timeUs: Us, timestamp: number): Promise<PictureFrame> {
    if (this.disposed) throw new Error('the video sampler is disposed');
    const v = this.video;
    const target = Math.min(Math.max(0, timeUs / 1e6), Math.max(0, (Number.isFinite(v.duration) ? v.duration : 0) - 0.001));
    if (Math.abs(v.currentTime - target) > 1e-4) await this.seek(target);
    const bitmap = await createImageBitmap(v);
    return Object.assign(bitmap, { timestamp, displayWidth: bitmap.width, displayHeight: bitmap.height });
  }

  private seek(seconds: number): Promise<void> {
    const v = this.video;
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { v.removeEventListener('seeked', onSeeked); reject(new Error('the video seek timed out')); }, SEEK_TIMEOUT_MS);
      const onSeeked = () => { clearTimeout(timer); resolve(); };
      v.addEventListener('seeked', onSeeked, { once: true });
      v.currentTime = seconds;
    });
  }
}

/** Frames in presentation order, like decodeStream, one seek per frame. The caller closes every frame. */
export async function* streamFromVideoElement(sampler: HtmlVideoSampler, video: DemuxedVideo, options: StreamOptions = {}): AsyncGenerator<PictureFrame, void, undefined> {
  const index = buildSeekIndex(video.samples);
  const startPos = presentationAt(index, options.fromUs ?? 0);
  const endPos = options.toUs === undefined ? index.order.length - 1 : Math.max(startPos, presentationAt(index, options.toUs));
  for (let p = startPos; p <= endPos; p++) {
    const s = video.samples[index.order[p]!]!;
    yield await sampler.frameAt(s.cts + s.duration / 2, s.cts);
  }
}

/** One small image per interval, same output as generateThumbnails. */
export async function thumbnailsFromVideoElement(sampler: HtmlVideoSampler, video: DemuxedVideo, options: ThumbnailOptions = {}): Promise<Thumbnail[]> {
  const every = options.everyUs ?? 1_000_000;
  const { width: sw, height: sh } = sampler.size;
  const width = options.width ?? 160;
  const height = Math.max(1, Math.round((width * sh) / sw));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const out: Thumbnail[] = [];
  for (let t = 0; t < video.info.durationUs; t += every) {
    if (options.signal?.aborted) break;
    const frame = await sampler.frameAt(t);
    try {
      drawUpright(ctx, frame, width, height, 0);
    } finally {
      frame.close();
    }
    out.push({ timeUs: t, blob: await canvas.convertToBlob({ type: options.type ?? 'image/jpeg', quality: options.quality ?? 0.7 }), width, height });
  }
  return out;
}
