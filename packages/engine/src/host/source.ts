import { fail, ok, type Result } from '../core/errors';
import { demuxVideo, FrameProvider, type DemuxedVideo, type ProviderOptions, type VideoTrackInfo } from '../media';
import { probeWebCodecs, type DecoderInfo } from './diagnostics';
import type { PictureFrame } from './picture';
import { decodeStream, type StreamOptions } from './stream';
import { generateThumbnails, type Thumbnail, type ThumbnailOptions } from './thumbnails';
import { HtmlVideoSampler, streamFromVideoElement, thumbnailsFromVideoElement } from './video-element';
import { decoderConfig, WebCodecsDecoderPort } from './webcodecs-port';

/** An opened video file: random access, sequential decode and thumbnails over one demuxed index. */
export interface VideoSource {
  /** Track facts. On the HTML5 video fallback the size is the shown size and rotation is 0. */
  readonly info: VideoTrackInfo;
  /** Which decoder is behind this source, and why a fallback was needed. */
  readonly decoder: DecoderInfo;
  /** Random access (scrubbing, paused frame). Frames are borrowed: draw them at once, never close them. */
  readonly frames: FrameProvider<PictureFrame>;
  /** Sequential decode for playback and export. The caller closes every frame. */
  stream(options?: StreamOptions): AsyncGenerator<PictureFrame, void, undefined>;
  thumbnails(options?: ThumbnailOptions): Promise<Thumbnail[]>;
  dispose(): void;
}

/**
 * Decodes with WebCodecs (hardware or software, the browser chooses). When WebCodecs is missing or cannot
 * decode this codec, falls back to an offscreen <video> element so the picture still renders.
 */
export async function openVideoSource(data: ArrayBuffer | Uint8Array, options?: ProviderOptions): Promise<Result<VideoSource>> {
  const demuxed = await demuxVideo(data);
  if (!demuxed.ok) return demuxed;
  const video: DemuxedVideo = demuxed.value;

  const probe = await probeWebCodecs(decoderConfig(video.info));
  if (probe.acceleration) {
    const frames = new FrameProvider<PictureFrame>(video.samples, new WebCodecsDecoderPort(video.info), options);
    return ok({
      info: video.info,
      decoder: { mode: probe.acceleration === 'hardware' ? 'webcodecs-hardware' : 'webcodecs-software', codec: video.info.codec, supported: true, reason: null },
      frames,
      stream: (o) => decodeStream(video, o),
      thumbnails: (o) => generateThumbnails(video, o),
      dispose: () => frames.dispose(),
    });
  }

  const reason = probe.reason ?? 'WebCodecs cannot decode this video';
  let sampler: HtmlVideoSampler;
  try {
    sampler = await HtmlVideoSampler.open(data);
  } catch {
    return fail('media-unsupported', reason); // neither decoder can play it
  }
  const { width, height } = sampler.size;
  // One seek per frame: decoding ahead would only waste them.
  const frames = new FrameProvider<PictureFrame>(video.samples, sampler, { ...options, prefetch: 0 });
  return ok({
    info: { ...video.info, width, height, rotation: 0 },
    decoder: { mode: 'html-video', codec: video.info.codec, supported: true, reason },
    frames,
    stream: (o) => streamFromVideoElement(sampler, video, o),
    thumbnails: (o) => thumbnailsFromVideoElement(sampler, video, o),
    dispose: () => frames.dispose(), // FrameProvider disposes the sampler, which owns the element
  });
}
