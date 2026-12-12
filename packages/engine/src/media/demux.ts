import { createFile, DataStream, Endianness, MP4BoxBuffer } from 'mp4box';
import { fail, ok, type Result } from '../core/errors';
import type { DemuxedSample, DemuxedVideo, VideoTrackInfo } from './types';

const toUs = (value: number, timescale: number) => Math.round((value * 1_000_000) / timescale);

/**
 * Reads the first video track of an MP4 / MOV file.
 * Spike-level shortcut kept on purpose: the whole file is read into memory (fine for phone clips).
 */
export async function demuxVideo(data: ArrayBuffer | Uint8Array): Promise<Result<DemuxedVideo>> {
  const ab =
    data instanceof ArrayBuffer ? data : (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);

  const mp4 = createFile(true); // keepMdatData: needed when the 'moov' box is at the end of the file
  let failure: string | null = null;
  let info: Omit<VideoTrackInfo, 'sampleCount'> | null = null;
  let expected = 0;
  const raw: { cts: number; dts: number; duration: number; timescale: number; isSync: boolean; data: Uint8Array }[] = [];

  mp4.onError = (_module: string, message: string) => { failure = message; };
  mp4.onReady = (movie) => {
    const track = movie.videoTracks[0];
    if (!track) { failure = 'no video track'; return; }
    expected = track.nb_samples;
    info = {
      codec: track.codec,
      width: track.video?.width ?? track.track_width,
      height: track.video?.height ?? track.track_height,
      rotation: rotationFromMatrix(track.matrix),
      durationUs: toUs(track.duration, track.timescale),
      description: readDescription(mp4.getTrackById(track.id)),
    };
    mp4.setExtractionOptions(track.id, null, { nbSamples: 1000 });
    mp4.start();
  };
  mp4.onSamples = (_id, _user, batch) => {
    for (const s of batch) {
      if (!s.data) continue;
      raw.push({ cts: s.cts, dts: s.dts, duration: s.duration, timescale: s.timescale, isSync: s.is_sync, data: s.data });
    }
  };

  try {
    mp4.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, 0));
    mp4.flush();
  } catch (e) {
    return fail('media-unreadable', `could not parse the file: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (failure) return fail('media-unreadable', failure);
  if (!info) return fail('media-unreadable', 'not an MP4/MOV file, or its index (moov) is missing');
  if (raw.length === 0 || raw.length < expected) return fail('media-unreadable', `read ${raw.length} of ${expected} samples`);

  // Normalize so the first presented frame is at 0 (removes B-frame delay offsets).
  const minCts = Math.min(...raw.map((r) => r.cts / r.timescale));
  const samples: DemuxedSample[] = raw.map((r, index) => ({
    index,
    cts: toUs(r.cts / r.timescale - minCts, 1),
    dts: toUs(r.dts / r.timescale - minCts, 1),
    duration: toUs(r.duration, r.timescale),
    isSync: r.isSync,
    size: r.data.byteLength,
    data: r.data,
  }));
  if (!samples[0]!.isSync) return fail('media-unreadable', 'the first sample is not a key frame');

  const last = samples.reduce((a, b) => (b.cts > a.cts ? b : a));
  const durationUs = Math.max((info as Omit<VideoTrackInfo, 'sampleCount'>).durationUs, last.cts + last.duration);
  return ok({ info: { ...(info as Omit<VideoTrackInfo, 'sampleCount'>), durationUs, sampleCount: samples.length }, samples });
}

/**
 * Rotation from the track's 3x3 transform matrix (16.16 fixed point: a, b, u, c, d, ...).
 * A clockwise rotation by t has a = cos t and b = sin t. Rounded to the nearest 90 degrees.
 */
function rotationFromMatrix(matrix: ArrayLike<number> | undefined): 0 | 90 | 180 | 270 {
  if (!matrix || matrix.length < 2) return 0;
  const a = (matrix[0] ?? 0) / 65536;
  const b = (matrix[1] ?? 0) / 65536;
  const degrees = (Math.atan2(b, a) * 180) / Math.PI;
  return ((((Math.round(degrees / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
}

// codec configuration box (avcC / hvcC / vpcC / av1C) -> bytes without the 8-byte box header
function readDescription(trak: unknown): Uint8Array | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const entry = (trak as any)?.mdia?.minf?.stbl?.stsd?.entries?.[0];
  const box = entry?.avcC ?? entry?.hvcC ?? entry?.vpcC ?? entry?.av1C;
  if (!box) return undefined;
  const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
  box.write(stream);
  return new Uint8Array(stream.buffer as ArrayBuffer, 8);
}
