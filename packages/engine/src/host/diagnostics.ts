// Capability detection and graceful fallback. Browser-only (entry "@reffect/engine/host"): src/core stays DOM-free.
// Nothing here runs at import time; every probe is an explicit call.

// ---- renderer: WebGL2 -> WebGL1 -> Canvas 2D --------------------------------------------------------------

export type RendererKind = 'webgl2' | 'webgl1' | '2d';
export type RendererContext = WebGL2RenderingContext | WebGLRenderingContext | CanvasRenderingContext2D;

export const FALLBACK_REASON = {
  webglUnavailable: 'WebGL unavailable',
  webgl2Unavailable: 'WebGL2 unavailable',
  contextLost: 'Context lost',
  default2d: 'Default 2D pipeline',
} as const;

export interface RendererState {
  kind: RendererKind;
  /** Why this is not the first choice. Null when the first choice is running. "Default 2D pipeline" when 2D was the only ask. */
  fallbackReason: string | null;
}

export interface RendererOptions {
  /** Contexts to try, in order. Default: WebGL2, WebGL1, 2D. */
  prefer?: readonly RendererKind[];
  /** Refuse a software-rendered WebGL (failIfMajorPerformanceCaveat) and fall through instead. */
  requireHardware?: boolean;
  context2d?: CanvasRenderingContext2DSettings;
}

const DEFAULT_CHAIN: readonly RendererKind[] = ['webgl2', 'webgl1', '2d'];

/**
 * The context a canvas draws with, and what happened on the way to it. If a WebGL context is lost the
 * renderer drops to 2D at once on a replacement canvas (a canvas cannot change context type), so the picture
 * never goes black: read `canvas` and `context` again after `onChange` fires.
 */
export class Renderer {
  private listeners = new Set<(state: RendererState) => void>();
  private cleanup: (() => void) | null = null;
  private current: { canvas: HTMLCanvasElement; kind: RendererKind; context: RendererContext; fallbackReason: string | null };

  constructor(canvas: HTMLCanvasElement, options: RendererOptions = {}) {
    const chain = options.prefer?.length ? options.prefer : DEFAULT_CHAIN;
    let found: { kind: RendererKind; context: RendererContext } | null = null;
    for (const kind of chain) {
      const context = open(canvas, kind, options);
      if (context) { found = { kind, context }; break; }
    }
    if (!found) throw new Error('no rendering context is available on this canvas');
    let fallbackReason: string | null = null;
    if (found.kind === '2d') fallbackReason = chain[0] === '2d' ? FALLBACK_REASON.default2d : FALLBACK_REASON.webglUnavailable;
    else if (found.kind !== chain[0]) fallbackReason = FALLBACK_REASON.webgl2Unavailable; // WebGL1 after a WebGL2 miss
    this.current = { canvas, ...found, fallbackReason };
    this.watch(options);
  }

  get canvas(): HTMLCanvasElement { return this.current.canvas; }
  get kind(): RendererKind { return this.current.kind; }
  get context(): RendererContext { return this.current.context; }
  get fallbackReason(): string | null { return this.current.fallbackReason; }
  get state(): RendererState { return { kind: this.current.kind, fallbackReason: this.current.fallbackReason }; }

  onChange(listener: (state: RendererState) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  dispose(): void {
    this.cleanup?.();
    this.cleanup = null;
    this.listeners.clear();
  }

  private watch(options: RendererOptions): void {
    const { canvas, kind } = this.current;
    if (kind === '2d') return;
    const onLost = (e: Event) => {
      e.preventDefault();
      canvas.removeEventListener('webglcontextlost', onLost);
      const next = canvas.ownerDocument.createElement('canvas');
      next.width = canvas.width;
      next.height = canvas.height;
      next.id = canvas.id;
      next.className = canvas.className;
      const context = next.getContext('2d', options.context2d);
      if (!context) return; // nothing left to fall back to; the owner keeps the lost canvas
      if (canvas.isConnected) canvas.replaceWith(next);
      this.current = { canvas: next, kind: '2d', context, fallbackReason: FALLBACK_REASON.contextLost };
      this.cleanup = null;
      for (const l of [...this.listeners]) l(this.state);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    this.cleanup = () => canvas.removeEventListener('webglcontextlost', onLost);
  }
}

function open(canvas: HTMLCanvasElement, kind: RendererKind, options: RendererOptions): RendererContext | null {
  try {
    if (kind === '2d') return canvas.getContext('2d', options.context2d);
    const attrs: WebGLContextAttributes = { failIfMajorPerformanceCaveat: options.requireHardware ?? false };
    return kind === 'webgl2' ? canvas.getContext('webgl2', attrs) : canvas.getContext('webgl', attrs);
  } catch {
    return null;
  }
}

/** Tries the chain on a canvas. Shorthand for `new Renderer(canvas, options)`. */
export const acquireRenderer = (canvas: HTMLCanvasElement, options?: RendererOptions): Renderer => new Renderer(canvas, options);

// ---- GPU ---------------------------------------------------------------------------------------------------

export interface GpuInfo {
  api: 'webgl2' | 'webgl1';
  vendor: string | null;
  /** The unmasked renderer string when the browser shares it ("ANGLE (NVIDIA ...)"), else the generic one. */
  renderer: string | null;
  /** True when the browser hid the real GPU name (WEBGL_debug_renderer_info missing). */
  masked: boolean;
  /** SwiftShader, llvmpipe, Microsoft Basic Render Driver and friends. */
  software: boolean;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|microsoft basic render|software rasteri|software renderer/i;
export const isSoftwareGpu = (renderer: string | null): boolean => !!renderer && SOFTWARE_GPU.test(renderer);

/** Reads the GPU through a throwaway WebGL context (released at once). Null when WebGL is not available. */
export function probeGpu(): GpuInfo | null {
  try {
    const canvas: HTMLCanvasElement | OffscreenCanvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
    const asCanvas = canvas as HTMLCanvasElement;
    const gl2 = asCanvas.getContext('webgl2');
    const gl: WebGL2RenderingContext | WebGLRenderingContext | null = gl2 ?? asCanvas.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
    const renderer = text(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const vendor = text(gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { api: gl2 ? 'webgl2' : 'webgl1', vendor, renderer, masked: !ext, software: isSoftwareGpu(renderer) };
  } catch {
    return null;
  }
}

// ---- decoder: WebCodecs -> HTML5 video ---------------------------------------------------------------------

export type DecoderMode = 'webcodecs-hardware' | 'webcodecs-software' | 'html-video';

export interface DecoderInfo {
  mode: DecoderMode;
  /** WebCodecs codec string of the video, for example "avc1.640028". */
  codec: string;
  /** Whether the active decoder can decode this video. */
  supported: boolean;
  /** Why the fallback is in use. Null on the WebCodecs path. */
  reason: string | null;
}

export interface WebCodecsProbe {
  /** Null when WebCodecs cannot decode this config. */
  acceleration: 'hardware' | 'software' | null;
  reason: string | null;
}

/** Asks the browser, without decoding anything, how it would decode this config. */
export async function probeWebCodecs(config: VideoDecoderConfig): Promise<WebCodecsProbe> {
  if (typeof VideoDecoder === 'undefined') return { acceleration: null, reason: 'this browser has no WebCodecs support' };
  try {
    if ((await VideoDecoder.isConfigSupported({ ...config, hardwareAcceleration: 'prefer-hardware' })).supported) return { acceleration: 'hardware', reason: null };
    if ((await VideoDecoder.isConfigSupported({ ...config, hardwareAcceleration: 'no-preference' })).supported) return { acceleration: 'software', reason: null };
    return { acceleration: null, reason: `this browser cannot decode "${config.codec}" (for example HEVC/H.265 on some systems)` };
  } catch (e) {
    return { acceleration: null, reason: e instanceof Error ? e.message : String(e) };
  }
}

// ---- frame timing ------------------------------------------------------------------------------------------

export interface FrameTiming {
  /** Duration of the last rendered frame, null before the first one. */
  lastMs: number | null;
  averageMs: number | null;
  worstMs: number | null;
  rendered: number;
  /** Frame requests that were replaced by a newer one before they were drawn. */
  dropped: number;
}

/** Cheap counters for the render loop: two numbers written per frame, nothing allocated. */
export class FrameStats {
  private last = 0;
  private total = 0;
  private worst = 0;
  private rendered = 0;
  private dropped = 0;

  record(ms: number): void {
    this.last = ms;
    this.total += ms;
    if (ms > this.worst) this.worst = ms;
    this.rendered++;
  }

  drop(count = 1): void {
    this.dropped += count;
  }

  reset(): void {
    this.last = this.total = this.worst = this.rendered = this.dropped = 0;
  }

  snapshot(): FrameTiming {
    const any = this.rendered > 0;
    return { lastMs: any ? this.last : null, averageMs: any ? this.total / this.rendered : null, worstMs: any ? this.worst : null, rendered: this.rendered, dropped: this.dropped };
  }
}

// ---- platform ----------------------------------------------------------------------------------------------

export interface PlatformInfo {
  os: string;
  browser: string;
  browserVersion: string;
}

const first = (ua: string, re: RegExp): string | null => re.exec(ua)?.[1] ?? null;

/** Reads the user-agent string. Pure, so it is testable; the studio passes navigator.userAgent. */
export function parseUserAgent(ua: string): PlatformInfo {
  let browser = 'Unknown';
  let version: string | null = null;
  const pick = (name: string, v: string | null) => { if (v && browser === 'Unknown') { browser = name; version = v; } };
  pick('Edge', first(ua, /\bEdg(?:e|A|iOS)?\/([\d.]+)/));
  pick('Opera', first(ua, /\bOPR\/([\d.]+)/));
  pick('Firefox', first(ua, /\b(?:Firefox|FxiOS)\/([\d.]+)/));
  pick('Chrome', first(ua, /\b(?:Chrome|CriOS)\/([\d.]+)/));
  pick('Safari', /\bSafari\//.test(ua) ? first(ua, /\bVersion\/([\d.]+)/) : null);

  let os = 'Unknown';
  if (/Windows NT 1[01]/.test(ua)) os = 'Windows 10/11';
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Linux|X11/.test(ua)) os = 'Linux';
  return { os, browser, browserVersion: version ?? '' };
}
