'use client';

import { useEffect, useState } from 'react';
import { collectDiagnostics, readLiveMetrics, type DiagnosticsReport } from '../_lib/diagnostics';
import { canLinkMedia, readMediaMode, writeMediaMode, type MediaMode } from '../_lib/storage';
import { DEFAULT_PROJECT_NAME, LOCALES, setLocale, T, useLocale, type Locale } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { CheckIcon, SettingsIcon } from './Icons';
import { Modal } from './Modal';
import { iconBtn, pillSecondary, sectionLabel } from './ui';

const SIZES = [
  { ratio: '16:9', w: 1920, h: 1080 },
  { ratio: '9:16', w: 1080, h: 1920 },
  { ratio: '1:1', w: 1080, h: 1080 },
  { ratio: '4:5', w: 1080, h: 1350 },
  { ratio: '4:3', w: 1440, h: 1080 },
  { ratio: '21:9', w: 2560, h: 1080 },
];
const FPS = [24, 25, 30, 50, 60];
const field = 'bg-canvas text-fg h-9 rounded-md px-3 text-sm outline-none transition-shadow duration-200 ease-standard focus:shadow-[0_0_0_2px_var(--color-cyan)]';

/** The gear in the header, and the settings dialog it opens: the project, the canvas size, the language, system diagnostics. */
export function SettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={T.settings} data-tip={T.settings} className={iconBtn}>
        <SettingsIcon />
      </button>
      {open && <SettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

function SettingsModal({ onClose }: { onClose(): void }) {
  const locale = useLocale();
  const project = useStudio(selectProject);
  const run = useStudio((s) => s.run);
  const hasMedia = Object.keys(project.media).length > 0;
  const { width, height, fps } = project.settings;
  const [name, setName] = useState<string | null>(null);
  const [size, setSize] = useState<{ w: string; h: string } | null>(null);

  const commitName = () => {
    const next = (name ?? project.name).trim() || DEFAULT_PROJECT_NAME;
    if (next !== project.name) run({ type: 'renameProject', name: next });
    setName(null);
  };
  const commitSize = () => {
    const w = Math.round(Number(size?.w ?? width));
    const h = Math.round(Number(size?.h ?? height));
    if (Number.isFinite(w) && Number.isFinite(h) && w >= 16 && h >= 16 && (w !== width || h !== height)) run({ type: 'setSettings', settings: { width: w, height: h } });
    setSize(null);
  };

  return (
    <Modal title={T.settings} onClose={onClose}>
      <div className="flex flex-col gap-6">
        {hasMedia && (
          <section className="flex flex-col gap-3">
            <h3 className={sectionLabel}>{T.settingsProject}</h3>
            <label className="flex flex-col gap-1.5 text-xs">
              <span className="text-fg-muted">{T.projectName}</span>
              <input
                dir="auto"
                maxLength={80}
                value={name ?? (project.name === DEFAULT_PROJECT_NAME ? '' : project.name)}
                placeholder={T.untitled}
                onChange={(e) => setName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                className={field}
              />
            </label>

            <div className="flex flex-col gap-2 text-xs">
              <span className="text-fg-muted">{T.canvasSize}</span>
              <div className="grid grid-cols-3 gap-2">
                {SIZES.map(({ ratio, w, h }) => {
                  const on = width === w && height === h;
                  const box = 28;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      aria-pressed={on}
                      onClick={() => run({ type: 'setSettings', settings: { width: w, height: h } })}
                      className={`flex flex-col items-center gap-1.5 rounded-md px-2 py-2.5 outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${on ? 'bg-raised text-fg shadow-[inset_0_0_0_1px_var(--color-cyan)]' : 'bg-canvas text-fg-muted hover:text-fg'}`}
                    >
                      <span className="rounded-[3px] border border-current" style={{ width: w >= h ? box : (box * w) / h, height: h > w ? box : (box * h) / w }} />
                      <bdi className="text-xs font-medium">{ratio}</bdi>
                      <bdi className="text-fg-subtle text-[10px]">{w}×{h}</bdi>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 items-end gap-2 text-xs" dir="ltr">
              <label className="flex flex-col gap-1.5">
                <span className="text-fg-muted">{T.fieldWidth} (px)</span>
                <input inputMode="numeric" value={size?.w ?? String(width)} onChange={(e) => setSize({ w: e.target.value, h: size?.h ?? String(height) })} onBlur={commitSize} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${field} tabular-nums`} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-fg-muted">{T.fieldHeight} (px)</span>
                <input inputMode="numeric" value={size?.h ?? String(height)} onChange={(e) => setSize({ w: size?.w ?? String(width), h: e.target.value })} onBlur={commitSize} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${field} tabular-nums`} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-fg-muted">{T.fpsLabel}</span>
                <select value={FPS.includes(fps) ? fps : fps} onChange={(e) => run({ type: 'setSettings', settings: { fps: Number(e.target.value) } })} className={field}>
                  {(FPS.includes(fps) ? FPS : [...FPS, fps]).map((f) => <option key={f} value={f}>{f} fps</option>)}
                </select>
              </label>
            </div>
          </section>
        )}

        <section role="radiogroup" aria-label={T.language} className="flex flex-col gap-3">
          <h3 className={sectionLabel}>{T.language}</h3>
          <div className="bg-canvas flex flex-col gap-1 rounded-md p-1">
            {(Object.keys(LOCALES) as Locale[]).map((code) => {
              const on = code === locale;
              return (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  lang={code}
                  onClick={() => setLocale(code)}
                  className={`flex h-9 items-center justify-between rounded-[calc(var(--radius-md)-4px)] px-3 text-sm outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${on ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg hover:bg-raised'}`}
                >
                  {LOCALES[code].label}
                  {on && <CheckIcon size={16} />}
                </button>
              );
            })}
          </div>
        </section>

        <MediaStorageSection />

        <DiagnosticsSection />
      </div>
    </Modal>
  );
}

/** Whether new media is copied into the browser (opens by itself every time) or linked to the original file (takes no space). */
function MediaStorageSection() {
  const [mode, setMode] = useState<MediaMode>('copy');
  const [canLink, setCanLink] = useState(false);
  useEffect(() => { setMode(readMediaMode()); setCanLink(canLinkMedia()); }, []); // browser-only values, read after the first render
  const choose = (m: MediaMode) => { writeMediaMode(m); setMode(m); };
  const option = (m: MediaMode, label: string, disabled = false) => (
    <label className={`flex items-center gap-2 text-xs ${disabled ? 'text-fg-subtle' : 'text-fg'}`}>
      <input type="radio" name="media-storage" checked={mode === m} disabled={disabled} onChange={() => choose(m)} className="accent-cyan" />
      {label}
    </label>
  );
  return (
    <section className="flex flex-col gap-3">
      <h3 className={sectionLabel}>{T.mediaStorage}</h3>
      {option('copy', T.mediaStorageCopy)}
      {option('link', T.mediaStorageLink, !canLink)}
      <p className="text-fg-subtle text-[11px]">{canLink ? T.mediaStorageHint : `${T.mediaStorageHint} ${T.mediaStorageLinkUnavailable}`}</p>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 text-xs">
      <span className="text-fg-muted shrink-0">{label}</span>
      <bdi dir="ltr" className="text-fg min-w-0 text-end break-words tabular-nums">{children}</bdi>
    </div>
  );
}

const yesNo = (v: boolean) => (v ? T.diagYes : T.diagNo);
const names = (list: { label: string | null }[]) => (list.length ? `${list.length}${list.some((d) => d.label) ? ` · ${list.map((d, i) => d.label ?? `#${i + 1}`).join(', ')}` : ''}` : '0');

/** Collected when the dialog opens (so editing never pays for it); only the cheap live numbers refresh while it stays open. */
function DiagnosticsSection() {
  const [report, setReport] = useState<DiagnosticsReport | null>(null);

  useEffect(() => {
    let alive = true;
    void collectDiagnostics().then((r) => { if (alive) setReport(r); });
    const timer = setInterval(() => setReport((r) => (r ? { ...r, ...readLiveMetrics() } : r)), 1000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  const copy = async () => {
    if (!report) return;
    const toast = useStudio.getState().showToast;
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      toast(T.diagnosticsCopied);
    } catch {
      toast(T.diagnosticsCopyFailed);
    }
  };

  const r = report;
  const none = T.diagUnavailable;
  return (
    <section className="flex flex-col gap-3">
      <h3 className={sectionLabel}>{T.settingsSystem}</h3>
      {!r ? (
        <p className="text-fg-subtle text-xs">{T.diagCollecting}</p>
      ) : (
        <>
          <div className="bg-canvas flex flex-col gap-2 rounded-md p-3">
            <Row label={T.diagAppVersion}>{r.app.version}</Row>
            <Row label={T.diagPlatform}>{r.environment.os}</Row>
            <Row label={T.diagBrowser}>{`${r.environment.browser} ${r.environment.browserVersion}`.trim()}</Row>
            <Row label={T.diagHardware}>{`${r.environment.hardwareConcurrency ?? '—'} / ${r.environment.deviceMemoryGb === null ? '—' : `~${r.environment.deviceMemoryGb} GB`}`}</Row>
            <Row label={T.diagAudioOut}>{r.devices.error ? none : names(r.devices.audioOutputs)}</Row>
            <Row label={T.diagAudioIn}>{r.devices.error ? none : names(r.devices.audioInputs)}</Row>
            <Row label={T.diagVideoIn}>{r.devices.error ? none : names(r.devices.videoInputs)}</Row>
            {r.devices.labelsHidden && <p className="text-fg-subtle text-[11px]">{T.diagLabelsHidden}</p>}
          </div>

          <div className="bg-canvas flex flex-col gap-2 rounded-md p-3">
            <h4 className="text-fg text-xs font-medium">{T.diagnosticsTitle}</h4>
            <Row label={T.diagRenderer}>{r.renderer.fallbackReason ? `${r.renderer.label} — ${r.renderer.fallbackReason}` : r.renderer.label}</Row>
            <Row label={T.diagDecoder}>
              {[r.decoder.label, r.decoder.codec, r.decoder.supported === null ? null : `${T.diagSupported}: ${yesNo(r.decoder.supported)}`, r.decoder.reason].filter(Boolean).join(' · ')}
            </Row>
            <Row label={T.diagCanvas}>{r.canvas ? r.canvas.summary : none}</Row>
            <Row label={T.diagGpu}>{r.gpu ? `${r.gpu.label}${r.gpu.software ? ' (software)' : ''} · ${r.gpu.api === 'webgl2' ? 'WebGL2' : 'WebGL1'}` : 'WebGL unavailable'}</Row>
            <Row label={T.diagFrames}>{r.frames.summary}</Row>
          </div>

          <button type="button" onClick={copy} className={`${pillSecondary} self-start`}>{T.diagnosticsCopy}</button>
        </>
      )}
    </section>
  );
}
