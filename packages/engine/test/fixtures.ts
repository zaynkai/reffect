import { readFileSync } from 'node:fs';
import { demuxVideo, type DemuxedVideo } from '../src/media';

export const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

/** 90 frames at 30 fps, 320x240, key frames every 30 frames, B-frames (decode order != display order). */
export async function h264(): Promise<DemuxedVideo> {
  const r = await demuxVideo(fixture('clip-h264-b.mp4'));
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
