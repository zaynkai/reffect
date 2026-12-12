import { fail, ok, type Result } from '../core/errors';
import { demuxVideo, FrameProvider, type DemuxedVideo, type ProviderOptions, type VideoTrackInfo } from '../media';
import { decodeStream, type StreamOptions } from './stream';
import { generateThumbnails, type Thumbnail, type ThumbnailOptions } from './thumbnails';
import { decoderConfig, WebCodecsDecoderPort } from './webcodecs-port';

/** An opened video file: random access, sequential decode and thumbnails over one demuxed index. */
export interface VideoSource {
  readonly info: VideoTrackInfo;
  /** Random access (scrubbing, paused frame). Frames are borrowed: draw them at once, never close them. */
  readonly frames: FrameProvider<VideoFrame>;
  /** Sequential decode for playback and export. The caller closes every frame. */
  stream(options?: StreamOptions): AsyncGenerator<VideoFrame, void, undefined>;
  thumbnails(options?: ThumbnailOptions): Promise<Thumbnail[]>;
  dispose(): void;
}

export async function openVideoSource(data: ArrayBuffer | Uint8Array, options?: ProviderOptions): Promise<Result<VideoSource>> {
  const demuxed = await demuxVideo(data);
  if (!demuxed.ok) return demuxed;
  const video: DemuxedVideo = demuxed.value;

  if (typeof VideoDecoder === 'undefined') return fail('media-unsupported', 'this browser has no WebCodecs support');
  const support = await VideoDecoder.isConfigSupported(decoderConfig(video.info));
  if (!support.supported) {
    return fail('media-unsupported', `this browser cannot decode "${video.info.codec}" (for example HEVC/H.265 on some systems)`);
  }

  const frames = new FrameProvider<VideoFrame>(video.samples, new WebCodecsDecoderPort(video.info), options);
  return ok({
    info: video.info,
    frames,
    stream: (o) => decodeStream(video, o),
    thumbnails: (o) => generateThumbnails(video, o),
    dispose: () => frames.dispose(),
  });
}
