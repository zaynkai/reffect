import type { Us } from '../core/time';
import { buildSeekIndex, presentationAt, syncAtOrBefore, type DemuxedVideo } from '../media';
import { chunkOf, decoderConfig } from './webcodecs-port';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export interface StreamOptions {
  /** First frame shown at or after this time. Default 0. */
  fromUs?: Us;
  /** Last frame shown at or before this time. Default: the end. */
  toUs?: Us;
}

/**
 * Sequential decode, in presentation order, with backpressure. This is the path for export and
 * playback; random access (scrubbing) goes through FrameProvider.
 *
 * The caller MUST close every frame it receives. Breaking out of the loop cleans up the decoder.
 */
export async function* decodeStream(video: DemuxedVideo, options: StreamOptions = {}): AsyncGenerator<VideoFrame, void, undefined> {
  const index = buildSeekIndex(video.samples);
  const startPos = presentationAt(index, options.fromUs ?? 0);
  const endPos = options.toUs === undefined ? index.order.length - 1 : Math.max(startPos, presentationAt(index, options.toUs));
  const startCts = video.samples[index.order[startPos]!]!.cts;
  const endCts = video.samples[index.order[endPos]!]!.cts;

  let minDecode = Infinity;
  let maxDecode = -Infinity;
  for (let p = startPos; p <= endPos; p++) {
    const d = index.order[p]!;
    minDecode = Math.min(minDecode, d);
    maxDecode = Math.max(maxDecode, d);
  }
  const from = syncAtOrBefore(index, minDecode);

  const queue: VideoFrame[] = [];
  let error: unknown = null;
  let fed = false;
  let cancelled = false;

  const decoder = new VideoDecoder({
    output: (frame) => {
      if (!cancelled && frame.timestamp >= startCts && frame.timestamp <= endCts) queue.push(frame);
      else frame.close();
    },
    error: (e) => { error = e; },
  });
  decoder.configure(decoderConfig(video.info));

  const feed = async () => {
    try {
      for (let i = from; i <= maxDecode && !cancelled; i++) {
        while (!cancelled && !error && (decoder.decodeQueueSize > 8 || queue.length > 6)) await tick();
        if (cancelled || error) return;
        decoder.decode(chunkOf(video.samples[i]!));
      }
      if (!cancelled && !error) await decoder.flush();
    } catch (e) {
      error = e;
    } finally {
      fed = true;
    }
  };
  void feed();

  try {
    while (true) {
      if (error) throw error instanceof Error ? error : new Error(String(error));
      const frame = queue.shift();
      if (frame) { yield frame; continue; }
      if (fed) break;
      await tick();
    }
  } finally {
    cancelled = true;
    for (const f of queue) f.close();
    queue.length = 0;
    if (decoder.state !== 'closed') decoder.close();
  }
}
