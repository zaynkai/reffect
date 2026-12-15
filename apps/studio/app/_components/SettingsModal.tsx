'use client';

import { useState } from 'react';
import { DEFAULT_PROJECT_NAME, LOCALES, setLocale, T, useLocale, type Locale } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { CheckIcon, SettingsIcon } from './Icons';
import { Modal } from './Modal';
import { iconBtn, sectionLabel } from './ui';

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

/** The gear in the header, and the settings dialog it opens: the project, the canvas size, the language. */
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
      </div>
    </Modal>
  );
}
