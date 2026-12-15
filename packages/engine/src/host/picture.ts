import type { FrameLike } from '../media';

/**
 * A decoded picture the compositor can draw: a WebCodecs VideoFrame, or an ImageBitmap tagged with its
 * time when the HTML5 video fallback produced it. Both are canvas image sources and both must be closed.
 */
export type PictureFrame = FrameLike & { readonly displayWidth: number; readonly displayHeight: number } & (VideoFrame | ImageBitmap);
