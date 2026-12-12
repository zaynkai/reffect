import type { Us } from '../core/time';

/** Per-sample metadata. Timestamps are integer microseconds, shifted so the first frame is at 0. */
export interface SampleInfo {
  /** Position in decode order. */
  index: number;
  /** Presentation time. */
  cts: Us;
  /** Decode time. */
  dts: Us;
  duration: Us;
  /** True for key frames (random access points). */
  isSync: boolean;
  size: number;
}

export interface DemuxedSample extends SampleInfo {
  data: Uint8Array;
}

export interface VideoTrackInfo {
  /** WebCodecs codec string, for example "avc1.640028". */
  codec: string;
  /** Coded size, before rotation. */
  width: number;
  height: number;
  /**
   * Clockwise degrees to turn the decoded picture so it shows upright. Phones record portrait video
   * as landscape frames plus a rotation, and decoders do not apply it.
   */
  rotation: 0 | 90 | 180 | 270;
  durationUs: Us;
  sampleCount: number;
  /** Codec-specific configuration record (avcC / hvcC / vpcC / av1C), without the box header. */
  description?: Uint8Array;
}

export interface DemuxedVideo {
  info: VideoTrackInfo;
  /** In decode order. */
  samples: DemuxedSample[];
}

/** Size of the picture as it should be displayed, after rotation. */
export function displaySize(info: Pick<VideoTrackInfo, 'width' | 'height' | 'rotation'>): { width: number; height: number } {
  return info.rotation === 90 || info.rotation === 270
    ? { width: info.height, height: info.width }
    : { width: info.width, height: info.height };
}
