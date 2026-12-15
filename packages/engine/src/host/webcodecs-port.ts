import type { DecoderPort, DemuxedSample, VideoTrackInfo } from '../media';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** DecoderPort backed by a WebCodecs VideoDecoder. One decoder is reused across runs. */
export class WebCodecsDecoderPort implements DecoderPort<VideoFrame> {
  private decoder: VideoDecoder | null = null;
  private run: { keep: (timestampUs: number) => boolean; out: VideoFrame[] } | null = null;
  private error: unknown = null;

  constructor(private readonly info: VideoTrackInfo) {}

  private ensure(): VideoDecoder {
    if (this.decoder && this.decoder.state !== 'closed') return this.decoder;
    this.error = null;
    const decoder = new VideoDecoder({
      output: (frame) => {
        // Frames nobody asked for are closed at once: an open frame pins decoder memory.
        if (this.run?.keep(frame.timestamp)) this.run.out.push(frame);
        else frame.close();
      },
      error: (e) => { this.error = e; },
    });
    decoder.configure(decoderConfig(this.info));
    this.decoder = decoder;
    return decoder;
  }

  async decode(samples: readonly DemuxedSample[], keep: (timestampUs: number) => boolean): Promise<VideoFrame[]> {
    const decoder = this.ensure();
    const run = { keep, out: [] as VideoFrame[] };
    this.run = run;
    try {
      for (const s of samples) {
        while (!this.error && decoder.decodeQueueSize > 8) await tick();
        if (this.error) throw this.error;
        decoder.decode(chunkOf(s));
      }
      await decoder.flush(); // after a flush the next chunk must be a key frame, which every run starts with
      if (this.error) throw this.error;
      return run.out;
    } catch (e) {
      for (const f of run.out) f.close();
      this.reset();
      throw e instanceof Error ? e : new Error(String(e));
    } finally {
      this.run = null;
    }
  }

  dispose(): void {
    this.reset();
  }

  private reset(): void {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
  }
}

export const decoderConfig = (info: VideoTrackInfo): VideoDecoderConfig => ({
  codec: info.codec,
  codedWidth: info.width,
  codedHeight: info.height,
  // Let the browser pick hardware or software decoding, whichever it has.
  hardwareAcceleration: 'no-preference',
  ...(info.description ? { description: info.description } : {}),
});

export const chunkOf = (s: DemuxedSample): EncodedVideoChunk =>
  new EncodedVideoChunk({ type: s.isSync ? 'key' : 'delta', timestamp: s.cts, duration: s.duration, data: s.data });
