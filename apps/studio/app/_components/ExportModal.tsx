'use client';

import { planAudio, projectDuration } from '@reffect/engine';
import { useEffect, useRef, useState } from 'react';
import { canExport, ExportError, exportProject } from '../_lib/export';
import { formatTime } from '../_lib/render';
import { DEFAULT_PROJECT_NAME, T } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { DownloadIcon } from './Icons';
import { Modal } from './Modal';
import { pillPrimary, pillSecondary } from './ui';

type Phase = 'idle' | 'running' | 'done' | 'error';
const SCALES = [1, 0.75, 0.5];

const fileName = (name: string) => `${(name === DEFAULT_PROJECT_NAME ? 'reffect' : name).replace(/[\\/:*?"<>|]+/g, '-').trim() || 'reffect'}.mp4`;

/** Export: pick a size, press start, watch it render, and the MP4 downloads itself. */
export function ExportModal({ onClose }: { onClose(): void }) {
  const project = useStudio(selectProject);
  const sources = useStudio((s) => s.sources);
  const audio = useStudio((s) => s.audio);
  const [scale, setScale] = useState(1);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState({ done: 0, total: 1 });
  const [message, setMessage] = useState('');
  const abort = useRef<AbortController | null>(null);
  const url = useRef<string | null>(null);

  const { width, height, fps } = project.settings;
  const duration = projectDuration(project);
  const supported = canExport();
  const evenPx = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);

  useEffect(() => () => { abort.current?.abort(); if (url.current) URL.revokeObjectURL(url.current); }, []);

  const save = (href: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName(project.name);
    a.click();
  };

  const start = async () => {
    if (useStudio.getState().playing) useStudio.getState().pause();
    abort.current = new AbortController();
    setPhase('running');
    setProgress({ done: 0, total: 1 });
    try {
      const blob = await exportProject({ project, sources, audio, scale, signal: abort.current.signal, onProgress: (done, total) => setProgress({ done, total }) });
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      save(url.current);
      setPhase('done');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') { setPhase('idle'); return; }
      setMessage(e instanceof ExportError ? (e.reason === 'empty' ? T.exportEmpty : T.exportUnsupported) : T.exportFailed);
      setPhase('error');
    }
  };

  const pct = Math.round((progress.done / progress.total) * 100);
  const running = phase === 'running';

  return (
    <Modal title={T.exportTitle} onClose={() => { if (!running) onClose(); else abort.current?.abort(); }} maxWidth="26rem">
      <div className="flex flex-col gap-5">
        <dl className="text-fg-muted grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
          <dt>{T.fieldSize}</dt><dd className="text-fg text-end"><bdi>{evenPx(width)}×{evenPx(height)}</bdi></dd>
          <dt>{T.fpsLabel}</dt><dd className="text-fg text-end"><bdi>{fps} fps</bdi></dd>
          <dt>{T.fieldDuration}</dt><dd className="text-fg text-end"><bdi>{formatTime(duration)}</bdi></dd>
        </dl>

        {phase === 'idle' && (
          <>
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
            <p className="text-fg-subtle text-xs">{duration === 0 ? T.exportEmpty : !supported ? T.exportUnsupported : planAudio(project).length > 0 ? T.exportHasAudio : ''}</p>
            <button type="button" disabled={duration === 0 || !supported} onClick={start} className={`${pillPrimary} h-11 w-full text-sm`}>
              <DownloadIcon size={16} />
              {T.exportStart}
            </button>
          </>
        )}

        {running && (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg-muted">{T.exportRendering}</span>
                <bdi className="text-fg tabular-nums">{pct}%</bdi>
              </div>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 w-full overflow-hidden rounded-full bg-white/10" dir="ltr">
                <div className="bg-cyan h-full rounded-full transition-[width] duration-150 ease-linear" style={{ width: `${pct}%` }} />
              </div>
              <bdi className="text-fg-subtle text-[11px] tabular-nums">{progress.done} / {progress.total}</bdi>
            </div>
            <button type="button" onClick={() => abort.current?.abort()} className={`${pillSecondary} h-11 w-full text-sm`}>{T.exportCancel}</button>
          </>
        )}

        {phase === 'done' && (
          <>
            <p className="text-fg text-sm">{T.exportDone}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => url.current && save(url.current)} className={`${pillPrimary} h-11 flex-1 text-sm`}><DownloadIcon size={16} />{T.exportAgain}</button>
              <button type="button" onClick={onClose} className={`${pillSecondary} h-11 flex-1 text-sm`}>{T.close}</button>
            </div>
          </>
        )}

        {phase === 'error' && (
          <>
            <p className="text-crimson text-sm">{message}</p>
            <button type="button" onClick={() => setPhase('idle')} className={`${pillSecondary} h-11 w-full text-sm`}>{T.close}</button>
          </>
        )}
      </div>
    </Modal>
  );
}
