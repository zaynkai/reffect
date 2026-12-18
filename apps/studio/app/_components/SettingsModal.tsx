'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { collectDiagnostics, readLiveMetrics, type DiagnosticsReport } from '../_lib/diagnostics';
import { canLinkMedia, readMediaMode, writeMediaMode, type MediaMode } from '../_lib/storage';
import { DEFAULT_PROJECT_NAME, LOCALES, setLocale, T, useLocale, type Locale } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { CpuIcon, FilmIcon, FolderIcon, GlobeIcon, SettingsIcon } from './Icons';
import { Modal } from './Modal';
import { iconBtn, pillSecondary } from './ui';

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

type SectionId = 'project' | 'language' | 'media' | 'system';

/** The gear in the header, and the settings dialog it opens. */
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

/** One setting: its name (and a line of help) on one side, the control on the other, a hairline under it. */
function Setting({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-fg text-sm">{label}</span>
        {hint && <span className="text-fg-subtle text-xs">{hint}</span>}
      </div>
      <div className="flex shrink-0 items-center justify-end">{children}</div>
    </div>
  );
}

/** A read-out: a name and a technical value. */
function Reading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3 text-sm">
      <span className="text-fg-muted shrink-0">{label}</span>
      <bdi dir="ltr" className="text-fg min-w-0 text-end text-xs break-words tabular-nums">{children}</bdi>
    </div>
  );
}

function SettingsModal({ onClose }: { onClose(): void }) {
  const [section, setSection] = useState<SectionId>('project');
  const items: { id: SectionId; label: string; Icon: typeof FilmIcon }[] = [
    { id: 'project', label: T.settingsProject, Icon: FilmIcon },
    { id: 'language', label: T.language, Icon: GlobeIcon },
    { id: 'media', label: T.mediaStorage, Icon: FolderIcon },
    { id: 'system', label: T.settingsSystem, Icon: CpuIcon },
  ];
  const current = items.find((i) => i.id === section)!;

  return (
    <Modal title={T.settings} onClose={onClose} maxWidth="52rem">
      <div className="flex flex-col gap-4 md:h-[28rem] md:flex-row md:gap-8">
        <nav role="tablist" aria-orientation="vertical" aria-label={T.settings} className="flex shrink-0 gap-1 overflow-x-auto md:w-48 md:flex-col md:overflow-visible">
          {items.map(({ id, label, Icon }) => {
            const on = id === section;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setSection(id)}
                className={`flex h-10 shrink-0 items-center gap-3 rounded-md px-3 text-start text-sm outline-2 outline-transparent transition-colors duration-200 focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${on ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg hover:bg-raised'}`}
              >
                <Icon size={18} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <div role="tabpanel" aria-label={current.label} className="min-w-0 flex-1 md:overflow-y-auto md:pe-2">
          <h3 className="text-fg text-base font-semibold">{current.label}</h3>
          <div className="divide-line mt-1 flex flex-col divide-y">
            {section === 'project' && <ProjectPanel />}
            {section === 'language' && <LanguagePanel />}
            {section === 'media' && <MediaPanel />}
            {section === 'system' && <SystemPanel />}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ProjectPanel() {
  const project = useStudio(selectProject);
  const run = useStudio((s) => s.run);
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
  const ratio = SIZES.find((s) => s.w === width && s.h === height)?.ratio ?? 'custom';
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); };

  return (
    <>
      <Setting label={T.projectName}>
        <input dir="auto" maxLength={80} value={name ?? (project.name === DEFAULT_PROJECT_NAME ? '' : project.name)} placeholder={T.untitled} onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={enter} className={`${field} w-56`} />
      </Setting>
      <Setting label={T.settingsRatio}>
        <select
          value={ratio}
          onChange={(e) => { const s = SIZES.find((x) => x.ratio === e.target.value); if (s) run({ type: 'setSettings', settings: { width: s.w, height: s.h } }); }}
          className={`${field} w-56`}
        >
          {SIZES.map((s) => <option key={s.ratio} value={s.ratio}>{s.ratio} · {s.w}×{s.h}</option>)}
          {ratio === 'custom' && <option value="custom">{T.settingsCustom}</option>}
        </select>
      </Setting>
      <Setting label={T.settingsSizePx}>
        <div dir="ltr" className="flex items-center gap-2">
          <input inputMode="numeric" aria-label={`${T.fieldWidth} (px)`} value={size?.w ?? String(width)} onChange={(e) => setSize({ w: e.target.value, h: size?.h ?? String(height) })} onBlur={commitSize} onKeyDown={enter} className={`${field} w-24 text-center tabular-nums`} />
          <span className="text-fg-subtle text-sm">×</span>
          <input inputMode="numeric" aria-label={`${T.fieldHeight} (px)`} value={size?.h ?? String(height)} onChange={(e) => setSize({ w: size?.w ?? String(width), h: e.target.value })} onBlur={commitSize} onKeyDown={enter} className={`${field} w-24 text-center tabular-nums`} />
        </div>
      </Setting>
      <Setting label={T.settingsFps}>
        <select value={fps} onChange={(e) => run({ type: 'setSettings', settings: { fps: Number(e.target.value) } })} className={`${field} w-56`}>
          {(FPS.includes(fps) ? FPS : [...FPS, fps]).map((f) => <option key={f} value={f}>{f} fps</option>)}
        </select>
      </Setting>
    </>
  );
}

function LanguagePanel() {
  const locale = useLocale();
  return (
    <Setting label={T.language} hint={T.settingsLanguageHint}>
      <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className={`${field} w-56`}>
        {(Object.keys(LOCALES) as Locale[]).map((code) => <option key={code} value={code} lang={code}>{LOCALES[code].label}</option>)}
      </select>
    </Setting>
  );
}

/** Whether new media is copied into the browser (opens by itself every time) or linked to the original file (takes no space). */
function MediaPanel() {
  const [mode, setMode] = useState<MediaMode>('copy');
  const [canLink, setCanLink] = useState(false);
  useEffect(() => { setMode(readMediaMode()); setCanLink(canLinkMedia()); }, []); // browser-only values, read after the first render
  return (
    <>
      <Setting label={T.mediaStorage}>
        <select value={mode} onChange={(e) => { const m = e.target.value as MediaMode; writeMediaMode(m); setMode(m); }} className={`${field} w-64`}>
          <option value="copy">{T.mediaStorageCopy}</option>
          <option value="link" disabled={!canLink}>{T.mediaStorageLink}</option>
        </select>
      </Setting>
      <p className="text-fg-subtle py-4 text-xs">{canLink ? T.mediaStorageHint : `${T.mediaStorageHint} ${T.mediaStorageLinkUnavailable}`}</p>
    </>
  );
}

const yesNo = (v: boolean) => (v ? T.diagYes : T.diagNo);
const names = (list: { label: string | null }[]) => (list.length ? `${list.length}${list.some((d) => d.label) ? ` · ${list.map((d, i) => d.label ?? `#${i + 1}`).join(', ')}` : ''}` : '0');

/** Collected when this section opens (so editing never pays for it); only the cheap live numbers refresh while it stays open. */
function SystemPanel() {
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
  if (!r) return <p className="text-fg-subtle py-4 text-xs">{T.diagCollecting}</p>;
  const none = T.diagUnavailable;
  return (
    <>
      <Reading label={T.diagAppVersion}>{r.app.version}</Reading>
      <Reading label={T.diagPlatform}>{r.environment.os}</Reading>
      <Reading label={T.diagBrowser}>{`${r.environment.browser} ${r.environment.browserVersion}`.trim()}</Reading>
      <Reading label={T.diagHardware}>{`${r.environment.hardwareConcurrency ?? '—'} / ${r.environment.deviceMemoryGb === null ? '—' : `~${r.environment.deviceMemoryGb} GB`}`}</Reading>
      <Reading label={T.diagAudioOut}>{r.devices.error ? none : names(r.devices.audioOutputs)}</Reading>
      <Reading label={T.diagAudioIn}>{r.devices.error ? none : names(r.devices.audioInputs)}</Reading>
      <Reading label={T.diagVideoIn}>{r.devices.error ? none : names(r.devices.videoInputs)}</Reading>
      {r.devices.labelsHidden && <p className="text-fg-subtle py-3 text-xs">{T.diagLabelsHidden}</p>}

      <h4 className="text-fg pt-5 pb-1 text-sm font-semibold">{T.settingsGraphics}</h4>
      <div className="divide-line flex flex-col divide-y">
        <Reading label={T.diagRenderer}>{r.renderer.fallbackReason ? `${r.renderer.label} — ${r.renderer.fallbackReason}` : r.renderer.label}</Reading>
        <Reading label={T.diagDecoder}>
          {[r.decoder.label, r.decoder.codec, r.decoder.supported === null ? null : `${T.diagSupported}: ${yesNo(r.decoder.supported)}`, r.decoder.reason].filter(Boolean).join(' · ')}
        </Reading>
        <Reading label={T.diagCanvas}>{r.canvas ? r.canvas.summary : none}</Reading>
        <Reading label={T.diagGpu}>{r.gpu ? `${r.gpu.label}${r.gpu.software ? ' (software)' : ''} · ${r.gpu.api === 'webgl2' ? 'WebGL2' : 'WebGL1'}` : 'WebGL unavailable'}</Reading>
        <Reading label={T.diagFrames}>{r.frames.summary}</Reading>
      </div>

      <div className="pt-4"><button type="button" onClick={copy} className={pillSecondary}>{T.diagnosticsCopy}</button></div>
    </>
  );
}
