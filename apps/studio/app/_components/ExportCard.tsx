'use client';

import { planAudio, planFrame, projectDuration } from '@reffect/engine';
import { useEffect, useRef, useState } from 'react';
import { loadExportAd, type ExportAd } from '../_lib/ads';
import { AUDIO_BITRATE, canExport, ExportError, exportProject, exportSize, videoBitrate, type ExportStage } from '../_lib/export';
import { canPickLocation, EXPORT_FORMATS, formatById, pickSaveLocation, safeFileName, type ExportFormatId } from '../_lib/export-formats';
import { formatTime, renderPlan } from '../_lib/render';
import { DEFAULT_PROJECT_NAME, T, useLocale } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { ArrowStartIcon, DownloadIcon } from './Icons';
import { pillPrimary, pillSecondary, sectionLabel } from './ui';

const SCALES = [1, 0.75, 0.5];
const PREVIEW_BOX = { w: 480, h: 360 };
const DEFAULT_SPEED = 40; // megapixels encoded per second, until this device has measured its own
const SPEED_KEY = 'reffect.export.speed';
const settingsKey = (projectId: string | null) => `reffect.export.settings.${projectId ?? 'none'}`;

interface Saved { format: ExportFormatId; scale: number; name: string | null }

/** The choices made last time for this project, kept so that a reload or a dropped connection does not lose them. */
function readSaved(projectId: string | null): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(settingsKey(projectId)) ?? '{}') as Partial<Saved>;
    return {
      format: EXPORT_FORMATS.some((f) => f.id === v.format) ? (v.format as ExportFormatId) : 'mp4',
      scale: SCALES.includes(v.scale as number) ? (v.scale as number) : 1,
      name: typeof v.name === 'string' && v.name ? v.name : null,
    };
  } catch { return { format: 'mp4', scale: 1, name: null }; }
}

const readSpeed = (): number => {
  try { const v = Number(localStorage.getItem(SPEED_KEY)); return v > 1 && v < 5000 ? v : DEFAULT_SPEED; } catch { return DEFAULT_SPEED; }
};

const clock = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const bytesLabel = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

type Phase = 'setup' | 'running' | 'done' | 'error';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 text-xs">
      <span className="text-fg-muted shrink-0">{label}</span>
      <bdi dir="ltr" className="text-fg min-w-0 text-end break-words tabular-nums">{children}</bdi>
    </div>
  );
}

/**
 * Export, on a card of its own: choose the type, size, name and place; watch the video being built; get the file.
 * Closing it, or cancelling, goes back to the editor and changes nothing in the project.
 */
export function ExportCard({ onClose }: { onClose(): void }) {
  const locale = useLocale();
  const project = useStudio(selectProject);
  const projectId = useStudio((s) => s.projectId);
  const sources = useStudio((s) => s.sources);
  const audio = useStudio((s) => s.audio);
  const playhead = useStudio((s) => s.playhead);

  const [saved] = useState(() => readSaved(projectId));
  const [format, setFormat] = useState<ExportFormatId>(saved.format);
  const [scale, setScale] = useState(saved.scale);
  const [typedName, setTypedName] = useState<string | null>(saved.name);
  const [handle, setHandle] = useState<FileSystemFileHandle | null>(null);
  const [phase, setPhase] = useState<Phase>('setup');
  const [stage, setStage] = useState<ExportStage>('prepare');
  const [progress, setProgress] = useState({ done: 0, total: 1 });
  const [, setTick] = useState(0);
  const [done, setDone] = useState<{ bytes: number; seconds: number; name: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [online, setOnline] = useState(true);
  const [ad, setAd] = useState<ExportAd | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const startedAt = useRef(0);
  const blobUrl = useRef<string | null>(null);

  const fmt = formatById(format);
  const { fps } = project.settings;
  const duration = projectDuration(project);
  const { width, height } = exportSize(project, scale);
  const total = Math.max(1, Math.ceil((duration / 1e6) * fps));
  const hasAudio = planAudio(project).length > 0;
  const supported = canExport();
  const defaultName = safeFileName(project.name === DEFAULT_PROJECT_NAME ? 'reffect' : project.name);
  const name = handle ? handle.name.replace(/\.[a-z0-9]{2,4}$/i, '') : typedName ?? defaultName;
  const fileName = `${safeFileName(name, defaultName)}${fmt.ext}`;
  const running = phase === 'running';

  const estSeconds = (width * height * total) / 1e6 / readSpeed();
  const estBytes = ((videoBitrate(width, height, fps) + (hasAudio ? AUDIO_BITRATE : 0)) * (duration / 1e6)) / 8;

  // The preview canvas keeps the project's proportions inside a fixed box.
  const fit = Math.min(PREVIEW_BOX.w / project.settings.width, PREVIEW_BOX.h / project.settings.height);
  const pw = Math.max(2, Math.round(project.settings.width * fit));
  const ph = Math.max(2, Math.round(project.settings.height * fit));

  // Keep the choices.
  useEffect(() => {
    try { localStorage.setItem(settingsKey(projectId), JSON.stringify({ format, scale, name: typedName } satisfies Saved)); } catch { /* still works this visit */ }
  }, [projectId, format, scale, typedName]);

  // Before starting, the preview shows the frame under the playhead.
  useEffect(() => {
    const ctx = preview.current?.getContext('2d');
    if (phase !== 'setup' || !ctx) return;
    void renderPlan(ctx, planFrame(project, playhead), sources, () => true);
  }, [phase, project, sources, playhead, pw, ph]);

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);

  // While it runs: a clock for elapsed and remaining time, a warning before the tab is closed, an ad if there is one.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    let alive = true;
    void loadExportAd({ locale, durationUs: duration }).then((a) => { if (alive) setAd(a); });
    return () => { alive = false; clearInterval(timer); window.removeEventListener('beforeunload', warn); };
  }, [running, locale, duration]);

  useEffect(() => () => { abort.current?.abort(); if (blobUrl.current) URL.revokeObjectURL(blobUrl.current); }, []);

  const leave = () => { abort.current?.abort(); onClose(); };

  // Keyboard stays inside the card while it is open, and goes back to where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const focusables = () => [...(box.current?.querySelectorAll<HTMLElement>('input, button, [tabindex]:not([tabindex="-1"]), a[href]') ?? [])].filter((el) => !(el as HTMLButtonElement).disabled);
    focusables()[1]?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trap, true);
    return () => { document.removeEventListener('keydown', trap, true); before?.focus?.(); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (running) abort.current?.abort(); // back to the settings; a second press leaves
      else onClose();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [running, onClose]);

  const chooseLocation = async () => {
    const picked = await pickSaveLocation(safeFileName(name, defaultName), fmt);
    if (picked) setHandle(picked);
  };

  const download = (href: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    a.click();
  };

  const start = async () => {
    if (useStudio.getState().playing) useStudio.getState().pause();
    const ac = new AbortController();
    abort.current = ac;
    setPhase('running');
    setStage('prepare');
    setProgress({ done: 0, total });
    setAd(null);
    startedAt.current = performance.now();
    try {
      const sink = handle ? await handle.createWritable() : undefined;
      const result = await exportProject({
        project, sources, audio, scale, format, sink, signal: ac.signal,
        onProgress: (d, t) => setProgress({ done: d, total: t }),
        onStage: setStage,
        onFrame: (c) => preview.current?.getContext('2d')?.drawImage(c, 0, 0, pw, ph),
      });
      const seconds = (performance.now() - startedAt.current) / 1000;
      try { // what this device manages, so the next estimate is closer
        const measured = (result.width * result.height * total) / 1e6 / Math.max(0.5, seconds);
        localStorage.setItem(SPEED_KEY, String(Math.round(readSpeed() * 0.5 + measured * 0.5)));
      } catch { /* an estimate is only an estimate */ }
      let bytes = 0;
      let savedName = fileName;
      if (result.blob) {
        if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
        blobUrl.current = URL.createObjectURL(result.blob);
        bytes = result.blob.size;
        download(blobUrl.current);
      } else if (handle) {
        bytes = (await handle.getFile()).size;
        savedName = handle.name;
      }
      setDone({ bytes, seconds, name: savedName });
      setPhase('done');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') { setPhase('setup'); return; }
      setProblem(e instanceof ExportError ? (e.reason === 'empty' ? T.exportEmpty : T.exportUnsupported) : T.exportFailed);
      setPhase('error');
    }
  };

  const elapsed = running ? (performance.now() - startedAt.current) / 1000 : 0;
  const ratio = progress.done / progress.total;
  const remaining = progress.done > 2 ? (elapsed * (1 - ratio)) / ratio : estSeconds;
  const pct = Math.round(ratio * 100);

  const steps: [ExportStage, string][] = [
    ['prepare', T.exportStagePrepare],
    ['video', T.exportStageVideo],
    ...(hasAudio ? ([['audio', T.exportStageAudio]] as [ExportStage, string][]) : []),
    ['finish', T.exportStageFinish],
  ];
  const stageIndex = steps.findIndex(([id]) => id === stage);

  const info = (
    <div className="bg-canvas flex flex-col gap-2 rounded-md p-3">
      <h3 className="text-fg text-xs font-medium">{T.exportYours}</h3>
      <Row label={T.exportFileName}>{fileName}</Row>
      <Row label={T.exportFileType}>{fmt.label}</Row>
      <Row label={T.fieldSize}>{width}×{height}</Row>
      <Row label={T.fpsLabel}>{fps} fps</Row>
      <Row label={T.fieldDuration}>{formatTime(duration)}</Row>
      <Row label={T.exportLocation}>{handle ? handle.name : T.exportLocationDownloads}</Row>
    </div>
  );

  const canvas = (
    <div className="bg-canvas relative flex items-center justify-center overflow-hidden rounded-md">
      <canvas ref={preview} width={pw} height={ph} aria-label={T.exportPreview} className="max-w-full" style={{ aspectRatio: `${pw} / ${ph}` }} />
    </div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={T.exportTitle} className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div ref={box} className="bg-panel flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-sm shadow-[0_24px_80px_rgb(0_0_0/0.7)]">
        <header className="flex h-12 shrink-0 items-center gap-2 px-2">
          <button type="button" onClick={leave} className="text-fg-muted hover:text-fg hover:bg-raised inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs outline-2 outline-transparent transition-[box-shadow,background-color,color] duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
            <span className="inline-flex rtl:-scale-x-100"><ArrowStartIcon size={16} /></span>
            {T.exportBack}
          </button>
          <h2 className={`${sectionLabel} ms-auto me-2`}>{T.exportTitle}</h2>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-6 pt-2">
          {!online && <p className="bg-canvas text-fg-muted mb-4 rounded-md p-3 text-xs">{T.exportOffline}</p>}

          {phase === 'setup' && (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2 text-xs">
                  <span className="text-fg-muted">{T.exportFileType}</span>
                  <div role="radiogroup" aria-label={T.exportFileType} className="bg-canvas flex gap-1 rounded-md p-1">
                    {EXPORT_FORMATS.map((f) => (
                      <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={`h-8 flex-1 rounded-[calc(var(--radius-md)-4px)] outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${format === f.id ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg'}`}>{f.label}</button>
                    ))}
                  </div>
                  <span className="text-fg-subtle">{fmt.description()}</span>
                </div>

                <label className="flex flex-col gap-2 text-xs">
                  <span className="text-fg-muted">{T.exportFileName}</span>
                  <span className="bg-canvas flex h-10 items-center rounded-md px-3 outline-2 outline-transparent focus-within:shadow-[0_0_0_2px_var(--color-cyan)]">
                    <input dir="auto" value={name} disabled={!!handle} maxLength={120} onChange={(e) => setTypedName(e.target.value)} className="text-fg min-w-0 flex-1 bg-transparent text-sm outline-none disabled:opacity-60" />
                    <bdi dir="ltr" className="text-fg-subtle ms-1 text-sm">{fmt.ext}</bdi>
                  </span>
                </label>

                <div className="flex flex-col gap-2 text-xs">
                  <span className="text-fg-muted">{T.exportLocation}</span>
                  <div className="flex items-center gap-2">
                    <span dir="auto" className="bg-canvas text-fg min-w-0 flex-1 truncate rounded-md px-3 py-2.5">{handle ? handle.name : T.exportLocationDownloads}</span>
                    {canPickLocation() && <button type="button" onClick={chooseLocation} className={`${pillSecondary} shrink-0`}>{handle ? T.exportLocationChange : T.exportLocationChoose}</button>}
                  </div>
                </div>

                <div role="radiogroup" aria-label={T.exportResolution} className="flex flex-col gap-2 text-xs">
                  <span className="text-fg-muted">{T.exportResolution}</span>
                  <div className="bg-canvas flex gap-1 rounded-md p-1">
                    {SCALES.map((sc) => (
                      <button key={sc} type="button" role="radio" aria-checked={scale === sc} onClick={() => setScale(sc)} className={`h-8 flex-1 rounded-[calc(var(--radius-md)-4px)] outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${scale === sc ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg'}`}>
                        <bdi>{sc === 1 ? T.exportFull : `${Math.round(sc * 100)}%`}</bdi>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {canvas}
                <div className="bg-canvas flex flex-col gap-2 rounded-md p-3">
                  <Row label={T.fieldSize}>{width}×{height} · {fps} fps</Row>
                  <Row label={T.fieldDuration}>{formatTime(duration)}</Row>
                  <Row label={T.exportExpectedTime}>≈ {clock(estSeconds)}</Row>
                  <Row label={T.exportExpectedSize}>≈ {bytesLabel(estBytes)}</Row>
                  <p className="text-fg-subtle text-[11px]">{T.exportExpectedTimeNote}</p>
                </div>
                <p className="text-fg-subtle text-xs">{duration === 0 ? T.exportEmpty : !supported ? T.exportUnsupported : hasAudio ? T.exportHasAudio : ''}</p>
                <button type="button" disabled={duration === 0 || !supported} onClick={start} className={`${pillPrimary} h-11 w-full text-sm`}>
                  <DownloadIcon size={16} />
                  {T.exportStart}
                </button>
              </div>
            </div>
          )}

          {running && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1fr)]">
              {canvas}
              {info}
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-end justify-between">
                    <span className="text-fg-muted text-xs">{T.exportRendering}</span>
                    <bdi className="text-fg text-2xl font-semibold tabular-nums">{pct}%</bdi>
                  </div>
                  <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} dir="ltr" className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="bg-cyan h-full rounded-full transition-[width] duration-150 ease-linear" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="bg-canvas mt-1 flex flex-col gap-1.5 rounded-md p-3">
                    <Row label={T.exportRemaining}>{clock(remaining)}</Row>
                    <Row label={T.exportElapsed}>{clock(elapsed)}</Row>
                    <Row label={T.exportFrames}>{progress.done} / {progress.total}</Row>
                  </div>
                </div>

                <ol className="flex flex-col gap-1.5 text-xs" aria-label={T.exportStageTitle}>
                  {steps.map(([id, label], i) => (
                    <li key={id} aria-current={i === stageIndex ? 'step' : undefined} className={i < stageIndex ? 'text-fg-muted' : i === stageIndex ? 'text-fg font-medium' : 'text-fg-subtle'}>
                      <span className="me-2 inline-block w-3 text-center">{i < stageIndex ? '✓' : i === stageIndex ? '•' : ''}</span>{label}
                    </li>
                  ))}
                </ol>

                {ad && <AdSlot ad={ad} />}

                <button type="button" onClick={() => abort.current?.abort()} className={`${pillSecondary} h-11 w-full text-sm`}>{T.exportCancel}</button>
              </div>
            </div>
          )}

          {phase === 'done' && done && (
            <div className="mx-auto flex max-w-md flex-col gap-5 py-6 text-center">
              <p className="text-fg text-base font-medium">{T.exportDone}</p>
              <div className="bg-canvas flex flex-col gap-2 rounded-md p-3 text-start">
                <Row label={T.exportSavedAs}>{done.name}</Row>
                {done.bytes > 0 && <Row label={T.exportExpectedSize}>{bytesLabel(done.bytes)}</Row>}
                <Row label={T.exportTook}>{clock(done.seconds)}</Row>
              </div>
              <p className="text-fg-subtle text-xs">{T.exportUntouched}</p>
              <div className="flex gap-2">
                {blobUrl.current && <button type="button" onClick={() => download(blobUrl.current!)} className={`${pillPrimary} h-11 flex-1 text-sm`}><DownloadIcon size={16} />{T.exportAgain}</button>}
                <button type="button" onClick={onClose} className={`${pillSecondary} h-11 flex-1 text-sm`}>{T.exportBack}</button>
              </div>
            </div>
          )}

          {phase === 'error' && (
            <div className="mx-auto flex max-w-md flex-col gap-5 py-6 text-center">
              <p className="text-crimson text-sm">{problem}</p>
              <p className="text-fg-subtle text-xs">{T.exportUntouched}</p>
              <button type="button" onClick={() => setPhase('setup')} className={`${pillSecondary} h-11 w-full text-sm`}>{T.exportRetry}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** An ad, if a provider returned one. Marked as an ad, with the reason it is here. */
function AdSlot({ ad }: { ad: ExportAd }) {
  const body = (
    <>
      {ad.imageUrl && <img src={ad.imageUrl} alt="" className="mb-2 max-h-32 w-full rounded-sm object-cover" />}
      <span className="text-fg block text-xs font-medium">{ad.title}</span>
      {ad.body && <span className="text-fg-muted mt-0.5 block text-xs">{ad.body}</span>}
      {ad.advertiser && <span className="text-fg-subtle mt-1 block text-[11px]">{ad.advertiser}</span>}
    </>
  );
  return (
    <aside className="bg-canvas flex flex-col gap-2 rounded-md p-3" aria-label={T.exportAdLabel}>
      <div className="flex items-center justify-between text-[11px]">
        <span className="bg-raised text-fg-muted rounded-sm px-1.5 py-0.5">{T.exportAdLabel}</span>
        <span tabIndex={0} role="note" aria-label={`${T.exportAdWhy} ${ad.reason}`} data-tip={ad.reason} className="text-fg-subtle hover:text-fg cursor-help underline decoration-dotted outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">{T.exportAdWhy}</span>
      </div>
      {ad.href ? <a href={ad.href} target="_blank" rel="sponsored noopener noreferrer" className="block">{body}</a> : <div>{body}</div>}
    </aside>
  );
}
