'use client';

import { planFrame, projectDuration } from '@reffect/engine';
import { useCallback, useEffect, useRef } from 'react';
import { formatTime, renderPlan } from '../_lib/render';
import { T } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { PauseIcon, PlayIcon, UploadIcon } from './Icons';
import { sectionCard, sectionLabel } from './ui';

const PREVIEW_WIDTH = 540;

export function Preview({ hasMedia, onImport }: { hasMedia: boolean; onImport: () => void }) {
  const project = useStudio(selectProject);
  const playhead = useStudio((s) => s.playhead);
  const sources = useStudio((s) => s.sources);
  const playing = useStudio((s) => s.playing);
  const togglePlay = useStudio((s) => s.togglePlay);
  const canvas = useRef<HTMLCanvasElement>(null);

  const { width, height, fps } = project.settings;
  const cw = PREVIEW_WIDTH;
  const ch = Math.round((PREVIEW_WIDTH * height) / width);

  // Rendering is coalesced: while one frame is being fetched, newer requests only mark "dirty" and
  // the latest state is rendered next. Playback and scrubbing therefore skip frames instead of queueing them.
  const latest = useRef({ project, playhead, sources });
  latest.current = { project, playhead, sources };
  const busy = useRef(false);
  const dirty = useRef(false);
  const render = useCallback(async () => {
    if (busy.current) { dirty.current = true; return; }
    busy.current = true;
    try {
      do {
        dirty.current = false;
        const ctx = canvas.current?.getContext('2d');
        if (!ctx) return;
        const { project: p, playhead: t, sources: src } = latest.current;
        await renderPlan(ctx, planFrame(p, t), src, () => !dirty.current);
      } while (dirty.current);
    } catch {
      /* a failed frame must not stop later ones */
    } finally {
      busy.current = false;
    }
  }, []);
  useEffect(() => { void render(); }, [project, playhead, sources, render]);

  const duration = projectDuration(project);

  return (
    <section className={sectionCard} aria-label={T.preview}>
      <div className="flex h-10 shrink-0 items-center justify-between px-3">
        <h2 className={sectionLabel}>{T.preview}</h2>
        <span className="text-fg-subtle text-[11px] tabular-nums">{width}×{height} · {fps} fps</span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center px-3">
        <div className="relative min-h-0 max-w-full flex-1" style={{ aspectRatio: `${width} / ${height}` }}>
          <canvas ref={canvas} id="preview-canvas" width={cw} height={ch} className="size-full bg-black" />
          {!hasMedia && (
            <button type="button" onClick={onImport} className="text-fg-muted hover:text-fg absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center transition-colors">
              <UploadIcon size={22} />
              <span className="text-fg text-sm font-medium">{T.emptyTitle}</span>
              <span className="text-fg-subtle max-w-52 text-xs">{T.emptyHint}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
        <span id="timecode" className="text-fg-muted font-mono text-xs tabular-nums">{formatTime(playhead)}</span>
        <button
          type="button"
          id="play-button"
          onClick={togglePlay}
          disabled={duration === 0}
          aria-label={playing ? T.pause : T.play}
          title={`${playing ? T.pause : T.play} (Space)`}
          className="bg-amber text-bg hover:brightness-110 inline-flex size-8 items-center justify-center rounded-full outline-2 outline-transparent transition-[filter,box-shadow] duration-150 focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] disabled:pointer-events-none disabled:opacity-35"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <span className="text-fg-subtle justify-self-end font-mono text-xs tabular-nums">{formatTime(duration)}</span>
      </div>
    </section>
  );
}
