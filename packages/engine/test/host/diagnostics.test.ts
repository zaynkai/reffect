import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireRenderer, FALLBACK_REASON, FrameStats, isSoftwareGpu, parseUserAgent, probeWebCodecs } from '../../src/host/diagnostics';

type Ctx = Record<string, unknown>;

/** A canvas that hands out the contexts it is told to, and records listeners. */
function fakeCanvas(available: Record<string, Ctx | null>, replacement?: unknown) {
  const listeners = new Map<string, (e: Event) => void>();
  const canvas = {
    width: 640, height: 360, id: 'preview-canvas', className: 'size-full', isConnected: false,
    getContext: vi.fn((kind: string) => available[kind] ?? null),
    addEventListener: (type: string, fn: (e: Event) => void) => { listeners.set(type, fn); },
    removeEventListener: (type: string) => { listeners.delete(type); },
    ownerDocument: { createElement: () => replacement ?? fakeCanvas({ '2d': { fake: 'replacement-2d' } }) },
    replaceWith: vi.fn(),
    fire: (type: string) => { let prevented = false; listeners.get(type)?.({ preventDefault: () => { prevented = true; } } as unknown as Event); return prevented; },
    listeners,
  };
  return canvas;
}
const asEl = (c: unknown) => c as HTMLCanvasElement;

describe('renderer fallback chain', () => {
  it('uses WebGL2 first with no fallback reason', () => {
    const r = acquireRenderer(asEl(fakeCanvas({ webgl2: { id: 2 }, webgl: { id: 1 }, '2d': { id: 0 } })));
    expect(r.kind).toBe('webgl2');
    expect(r.fallbackReason).toBeNull();
  });

  it('falls to WebGL1 when WebGL2 is missing', () => {
    const r = acquireRenderer(asEl(fakeCanvas({ webgl: { id: 1 }, '2d': { id: 0 } })));
    expect(r.kind).toBe('webgl1');
    expect(r.fallbackReason).toBe(FALLBACK_REASON.webgl2Unavailable);
  });

  it('falls to Canvas 2D when no WebGL exists', () => {
    const r = acquireRenderer(asEl(fakeCanvas({ '2d': { id: 0 } })));
    expect(r.kind).toBe('2d');
    expect(r.fallbackReason).toBe('WebGL unavailable');
  });

  it('reports the default pipeline when 2D is the only ask', () => {
    const c = fakeCanvas({ webgl2: { id: 2 }, '2d': { id: 0 } });
    const r = acquireRenderer(asEl(c), { prefer: ['2d'] });
    expect(r.kind).toBe('2d');
    expect(r.fallbackReason).toBe('Default 2D pipeline');
    expect(c.getContext).not.toHaveBeenCalledWith('webgl2', expect.anything()); // a GL context would lock the canvas out of 2D
  });

  it('treats a throwing getContext as unavailable', () => {
    const c = fakeCanvas({ '2d': { id: 0 } });
    c.getContext.mockImplementation((kind: string) => { if (kind !== '2d') throw new Error('blocked'); return { id: 0 }; });
    expect(acquireRenderer(asEl(c)).kind).toBe('2d');
  });

  it('drops to a 2D replacement canvas when the context is lost', () => {
    const c = fakeCanvas({ webgl2: { id: 2 } });
    c.isConnected = true;
    const r = acquireRenderer(asEl(c));
    const seen: string[] = [];
    r.onChange((s) => seen.push(`${s.kind}:${s.fallbackReason}`));
    expect(c.fire('webglcontextlost')).toBe(true); // preventDefault, so the browser may restore it later
    expect(r.kind).toBe('2d');
    expect(r.fallbackReason).toBe('Context lost');
    expect(r.canvas).not.toBe(c);
    expect(c.replaceWith).toHaveBeenCalledWith(r.canvas);
    expect(seen).toEqual(['2d:Context lost']);
  });

  it('stops listening after dispose', () => {
    const c = fakeCanvas({ webgl2: { id: 2 } });
    const r = acquireRenderer(asEl(c));
    r.dispose();
    expect(c.listeners.size).toBe(0);
  });

  it('throws when nothing works', () => {
    expect(() => acquireRenderer(asEl(fakeCanvas({})))).toThrow();
  });
});

describe('gpu classification', () => {
  it('flags software renderers', () => {
    expect(isSoftwareGpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareGpu('Microsoft Basic Render Driver')).toBe(true);
    expect(isSoftwareGpu('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
  });
  it('leaves real GPUs alone', () => {
    expect(isSoftwareGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(isSoftwareGpu(null)).toBe(false);
  });
});

describe('decoder probe', () => {
  afterEach(() => vi.unstubAllGlobals());
  const config = { codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 } as VideoDecoderConfig;

  it('reports hardware when prefer-hardware is supported', async () => {
    vi.stubGlobal('VideoDecoder', { isConfigSupported: async (c: VideoDecoderConfig) => ({ supported: c.hardwareAcceleration === 'prefer-hardware' || c.hardwareAcceleration === 'no-preference' }) });
    expect((await probeWebCodecs(config)).acceleration).toBe('hardware');
  });
  it('reports software when only no-preference works', async () => {
    vi.stubGlobal('VideoDecoder', { isConfigSupported: async (c: VideoDecoderConfig) => ({ supported: c.hardwareAcceleration === 'no-preference' }) });
    expect((await probeWebCodecs(config)).acceleration).toBe('software');
  });
  it('reports unsupported with the codec in the reason', async () => {
    vi.stubGlobal('VideoDecoder', { isConfigSupported: async () => ({ supported: false }) });
    const p = await probeWebCodecs({ ...config, codec: 'hvc1.1.6.L93.B0' });
    expect(p.acceleration).toBeNull();
    expect(p.reason).toContain('hvc1.1.6.L93.B0');
  });
  it('reports a missing VideoDecoder', async () => {
    vi.stubGlobal('VideoDecoder', undefined);
    expect((await probeWebCodecs(config)).reason).toMatch(/no WebCodecs/);
  });
  it('survives isConfigSupported throwing', async () => {
    vi.stubGlobal('VideoDecoder', { isConfigSupported: async () => { throw new TypeError('bad config'); } });
    expect((await probeWebCodecs(config)).reason).toBe('bad config');
  });
});

describe('FrameStats', () => {
  it('starts empty', () => {
    expect(new FrameStats().snapshot()).toEqual({ lastMs: null, averageMs: null, worstMs: null, rendered: 0, dropped: 0 });
  });
  it('tracks last, average, worst and drops', () => {
    const s = new FrameStats();
    s.record(4); s.record(10); s.record(4.2); s.drop(); s.drop(2);
    const snap = s.snapshot();
    expect(snap.lastMs).toBe(4.2);
    expect(snap.worstMs).toBe(10);
    expect(snap.averageMs).toBeCloseTo(6.0667, 3);
    expect(snap.rendered).toBe(3);
    expect(snap.dropped).toBe(3);
    s.reset();
    expect(s.snapshot().rendered).toBe(0);
  });
});

describe('parseUserAgent', () => {
  const cases: [string, string, string, string][] = [
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.60 Safari/537.36', 'Windows 10/11', 'Chrome', '124.0.6367.60'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.2478.51', 'Windows 10/11', 'Edge', '124.0.2478.51'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0', 'Linux', 'Firefox', '125.0'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15', 'macOS', 'Safari', '17.4'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', 'iOS', 'Safari', '17.4'],
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36', 'Android', 'Chrome', '124.0.0.0'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36 OPR/110.0.0.0', 'Windows 10/11', 'Opera', '110.0.0.0'],
  ];
  it.each(cases)('%s', (ua, os, browser, version) => {
    expect(parseUserAgent(ua)).toEqual({ os, browser, browserVersion: version });
  });
  it('copes with nothing', () => {
    expect(parseUserAgent('')).toEqual({ os: 'Unknown', browser: 'Unknown', browserVersion: '' });
  });
});
