// Live render and hardware telemetry for the Settings dialog. Nothing here runs until collectDiagnostics()
// is called, which only happens when the dialog opens, so normal editing pays nothing for it. The only
// always-on cost is FrameStats: two additions per rendered frame.
import { FrameStats, parseUserAgent, probeGpu, type DecoderInfo, type FrameTiming, type GpuInfo, type RendererKind, type RendererState } from '@reffect/engine/host';
import { useStudio } from '../_state/studio';

/** Fed by the preview's render loop. */
export const frameStats = new FrameStats();

let rendererState: RendererState | null = null;
/** The preview reports which renderer it ended up with. */
export const reportRenderer = (state: RendererState) => { rendererState = state; };

export interface DeviceEntry { label: string | null }
export interface DeviceReport {
  audioOutputs: DeviceEntry[];
  audioInputs: DeviceEntry[];
  videoInputs: DeviceEntry[];
  /** Browsers hide device names until the page has been given microphone or camera access. */
  labelsHidden: boolean;
  error: string | null;
}

export interface CanvasMetrics {
  bufferWidth: number;
  bufferHeight: number;
  displayWidth: number;
  displayHeight: number;
  dpr: number;
}

export interface DiagnosticsReport {
  generatedAt: string;
  app: { version: string };
  environment: { os: string; browser: string; browserVersion: string; userAgent: string; language: string; secureContext: boolean; hardwareConcurrency: number | null; deviceMemoryGb: number | null };
  renderer: { label: string; kind: RendererKind | null; fallbackReason: string | null };
  decoder: { label: string; mode: DecoderInfo['mode'] | null; codec: string | null; supported: boolean | null; reason: string | null; webCodecsAvailable: boolean; videoSources: number };
  canvas: (CanvasMetrics & { summary: string }) | null;
  gpu: (GpuInfo & { label: string }) | null;
  frames: FrameTiming & { summary: string };
  devices: DeviceReport;
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

let gpuCache: GpuInfo | null | undefined;
const gpu = (): GpuInfo | null => (gpuCache === undefined ? (gpuCache = probeGpu()) : gpuCache); // the GPU does not change, and contexts are limited

export const rendererLabel = (state: RendererState | null, g: GpuInfo | null): string => {
  if (!state) return 'Not started';
  if (state.kind === 'webgl2') return `WebGL2 (${g?.software ? 'Software' : 'Hardware'})`;
  if (state.kind === 'webgl1') return 'WebGL1';
  return state.fallbackReason === 'Default 2D pipeline' ? 'Canvas 2D' : 'Canvas 2D (Fallback)';
};

export const decoderLabel = (mode: DecoderInfo['mode'] | null, webCodecsAvailable: boolean): string => {
  if (mode === 'webcodecs-hardware') return 'WebCodecs (Hardware)';
  if (mode === 'webcodecs-software') return 'WebCodecs (Software)';
  if (mode === 'html-video') return 'HTML5 Video Fallback';
  return webCodecsAvailable ? 'WebCodecs (no video loaded)' : 'HTML5 Video Fallback (no WebCodecs)';
};

export const canvasSummary = (m: CanvasMetrics): string => `Buffer: ${m.bufferWidth}×${m.bufferHeight} | Display: ${m.displayWidth}×${m.displayHeight} | DPR: ${m.dpr.toFixed(2)}`;

export const framesSummary = (t: FrameTiming): string => (t.lastMs === null ? `— | Dropped: ${t.dropped}` : `${t.lastMs.toFixed(1)}ms | Dropped: ${t.dropped}`);

/** The preview canvas as it is right now. Cheap: safe to poll. */
export function readCanvasMetrics(): CanvasMetrics | null {
  const el = document.getElementById('preview-canvas') as HTMLCanvasElement | null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { bufferWidth: el.width, bufferHeight: el.height, displayWidth: Math.round(r.width), displayHeight: Math.round(r.height), dpr: window.devicePixelRatio || 1 };
}

/** The parts that change while the dialog is open. Cheap: safe to poll. */
export function readLiveMetrics(): { canvas: DiagnosticsReport['canvas']; frames: DiagnosticsReport['frames'] } {
  const m = readCanvasMetrics();
  const t = frameStats.snapshot();
  return { canvas: m && { ...m, summary: canvasSummary(m) }, frames: { ...t, summary: framesSummary(t) } };
}

async function readDevices(): Promise<DeviceReport> {
  const empty: DeviceReport = { audioOutputs: [], audioInputs: [], videoInputs: [], labelsHidden: false, error: null };
  if (!navigator.mediaDevices?.enumerateDevices) return { ...empty, error: 'Device enumeration is not available' };
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    const of = (kind: MediaDeviceKind): DeviceEntry[] => list.filter((d) => d.kind === kind).map((d) => ({ label: d.label || null }));
    return { audioOutputs: of('audiooutput'), audioInputs: of('audioinput'), videoInputs: of('videoinput'), labelsHidden: list.some((d) => !d.label), error: null };
  } catch (e) {
    return { ...empty, error: e instanceof Error ? e.message : String(e) }; // blocked by a permissions policy, for example
  }
}

export async function collectDiagnostics(): Promise<DiagnosticsReport> {
  const devices = readDevices(); // starts now, finishes while the rest is read
  await nextTask(); // let the dialog paint before the synchronous probes
  const nav = navigator as Navigator & { deviceMemory?: number };
  const platform = parseUserAgent(nav.userAgent);
  const g = gpu();
  const webCodecsAvailable = typeof VideoDecoder !== 'undefined';
  const videoSources = Object.values(useStudio.getState().sources);
  const active = videoSources[0]?.decoder ?? null;
  const live = readLiveMetrics();
  const version = process.env.NEXT_PUBLIC_APP_VERSION;

  return {
    generatedAt: new Date().toISOString(),
    app: { version: version ? `v${version}` : 'unknown' },
    environment: {
      os: platform.os,
      browser: platform.browser,
      browserVersion: platform.browserVersion,
      userAgent: nav.userAgent,
      language: nav.language,
      secureContext: window.isSecureContext, // false on http://192.168.x.x: no WebCodecs, clipboard or device list there
      hardwareConcurrency: nav.hardwareConcurrency || null,
      deviceMemoryGb: nav.deviceMemory ?? null,
    },
    renderer: { label: rendererLabel(rendererState, g), kind: rendererState?.kind ?? null, fallbackReason: rendererState?.fallbackReason ?? null },
    decoder: {
      label: decoderLabel(active?.mode ?? null, webCodecsAvailable),
      mode: active?.mode ?? null,
      codec: active?.codec ?? null,
      supported: active ? active.supported : null,
      reason: active?.reason ?? null,
      webCodecsAvailable,
      videoSources: videoSources.length,
    },
    canvas: live.canvas,
    gpu: g && { ...g, label: g.renderer ?? (g.masked ? 'Hidden by the browser' : 'Unknown') },
    frames: live.frames,
    devices: await devices,
  };
}
