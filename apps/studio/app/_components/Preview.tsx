'use client';

import { findClip, planFrame, projectDuration, type Project } from '@reffect/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatTime, renderPlan } from '../_lib/render';
import { T } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { Back10Icon, Forward10Icon, MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon, RepeatIcon } from './Icons';
import { iconBtn, MEDIA_MIME, sectionCard, sectionLabel } from './ui';

const PREVIEW_WIDTH = 540;
const FOCUS_WIDTH = 810; // a bigger picture when it fills the window
const SNAP_PX = 8; // how close to the centre a drag has to get before it locks on

export function Preview({ className = '' }: { className?: string }) {
  const project = useStudio(selectProject);
  const playhead = useStudio((s) => s.playhead);
  const sources = useStudio((s) => s.sources);
  const playing = useStudio((s) => s.playing);
  const togglePlay = useStudio((s) => s.togglePlay);
  const loop = useStudio((s) => s.loop);
  const toggleLoop = useStudio((s) => s.toggleLoop);
  const skip = useStudio((s) => s.skip);
  const dragMediaId = useStudio((s) => s.dragMediaId);
  const addMediaToTimeline = useStudio((s) => s.addMediaToTimeline);
  const setDragMedia = useStudio((s) => s.setDragMedia);
  const focus = useStudio((s) => s.focus);
  const toggleFocus = useStudio((s) => s.toggleFocus);
  const selection = useStudio((s) => s.selection);
  const updateClip = useStudio((s) => s.updateClip);
  const [over, setOver] = useState(false); // a media item is hovering over the picture
  const canvas = useRef<HTMLCanvasElement>(null);

  const { width, height, fps } = project.settings;
  const cw = focus ? FOCUS_WIDTH : PREVIEW_WIDTH;
  const ch = Math.round((cw * height) / width);

  // Dragging on the picture moves the selected text or video; the centre lines pull it in.
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; x0: number; y0: number } | null>(null);
  const [live, setLive] = useState<{ clipId: string; x: number; y: number; snapX: boolean; snapY: boolean } | null>(null);
  const target = (() => {
    if (selection.length !== 1 || playing) return null;
    const c = findClip(project, selection[0]!)?.clip;
    if (!c || (c.kind !== 'video' && c.kind !== 'text')) return null;
    return playhead >= c.start && playhead < c.start + c.duration ? c : null;
  })();
  const shown = useMemo<Project>(() => {
    if (!live) return project;
    return { ...project, tracks: project.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === live.clipId && 'transform' in c ? { ...c, transform: { ...c.transform, x: live.x, y: live.y } } : c)) })) };
  }, [project, live]);

  // Rendering is coalesced: while one frame is being fetched, newer requests only mark "dirty" and
  // the latest state is rendered next. Playback and scrubbing therefore skip frames instead of queueing them.
  const latest = useRef({ project: shown, playhead, sources });
  latest.current = { project: shown, playhead, sources };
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
  useEffect(() => { void render(); }, [shown, playhead, sources, render, cw]);

  const duration = projectDuration(project);

  return (
    <section
      className={`${sectionCard} ${className} transition-shadow duration-200 ease-standard ${over ? 'shadow-[inset_0_0_0_2px_var(--color-cyan)]' : ''}`}
      aria-label={T.preview}
      onDragOver={(e) => {
        if (!dragMediaId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(MEDIA_MIME) || dragMediaId;
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        addMediaToTimeline(id); // dropping on the picture adds it to the timeline
        setDragMedia(null);
        setOver(false);
      }}
    >
      <div className="flex h-10 shrink-0 items-center justify-between px-3">
        <h2 className={sectionLabel}>{T.preview}</h2>
        <div className="flex items-center gap-1">
          <span className="text-fg-subtle text-[11px] tabular-nums"><bdi>{width}×{height} · {fps} fps</bdi></span>
          <button type="button" onClick={toggleFocus} aria-pressed={focus} aria-label={focus ? T.exitFocus : T.focusPreview} data-tip={focus ? T.exitFocus : T.focusPreview} className={iconBtn}>
            {focus ? <MinimizeIcon size={16} /> : <MaximizeIcon size={16} />}
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center px-3">
        <div
          ref={stage}
          className={`relative min-h-0 max-w-full flex-1 touch-none ${target ? 'cursor-grab active:cursor-grabbing' : ''}`}
          style={{ aspectRatio: `${width} / ${height}` }}
          onPointerDown={(e) => {
            if (!target || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, x0: target.transform.x, y0: target.transform.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            const rect = stage.current?.getBoundingClientRect();
            if (!d || !target || !rect) return;
            let x = d.x0 + (e.clientX - d.px) / rect.width;
            let y = d.y0 + (e.clientY - d.py) / rect.height;
            const snapX = !e.altKey && Math.abs(x * rect.width) <= SNAP_PX; // Alt turns snapping off
            const snapY = !e.altKey && Math.abs(y * rect.height) <= SNAP_PX;
            if (snapX) x = 0;
            if (snapY) y = 0;
            setLive({ clipId: target.id, x, y, snapX, snapY });
          }}
          onPointerUp={() => {
            const l = live;
            drag.current = null;
            setLive(null);
            if (l && target && (l.x !== target.transform.x || l.y !== target.transform.y)) updateClip(l.clipId, { transform: { x: l.x, y: l.y } });
          }}
          onPointerCancel={() => { drag.current = null; setLive(null); }}
        >
          <canvas ref={canvas} id="preview-canvas" width={cw} height={ch} className="size-full bg-black" />
          {live?.snapX && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-y-0 start-1/2 w-px" />}
          {live?.snapY && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-x-0 top-1/2 h-px" />}
          {over && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60 p-6 text-center text-sm">{T.dropToAdd}</div>
          )}
          {duration === 0 && !over && (
            <div className="text-fg-subtle pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-xs">{T.previewEmpty}</div>
          )}
        </div>
      </div>

      <div className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
        <div className="justify-self-start"><TimeField playhead={playhead} disabled={duration === 0} /></div>
        {/* Transport stays left-to-right in every language; the spacer keeps Play centred against Repeat */}
        <div dir="ltr" className="flex items-center gap-1">
          <span aria-hidden className="size-8" />
          <button type="button" onClick={() => skip(-10)} disabled={duration === 0} aria-label={T.back10} data-tip={T.back10} className={iconBtn}><Back10Icon size={18} /></button>
          <button
          type="button"
          id="play-button"
          onClick={togglePlay}
          disabled={duration === 0}
          aria-label={playing ? T.pause : T.play}
          data-tip={`${playing ? T.pause : T.play} (Space)`}
          className="bg-raised text-fg hover:bg-white/25 inline-flex size-8 items-center justify-center rounded-full outline-2 outline-transparent transition-shadow duration-150 focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] disabled:cursor-default disabled:opacity-35"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
          <button type="button" onClick={() => skip(10)} disabled={duration === 0} aria-label={T.forward10} data-tip={T.forward10} className={iconBtn}><Forward10Icon size={18} /></button>
          <button
            type="button"
            onClick={toggleLoop}
            aria-pressed={loop}
            aria-label={T.repeat}
            data-tip={T.repeat}
            className={`inline-flex size-8 shrink-0 items-center justify-center rounded-sm outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${loop ? 'bg-raised text-cyan' : 'text-fg-muted hover:text-fg hover:bg-raised'}`}
          >
            <RepeatIcon size={16} />
          </button>
        </div>
        <span className="text-fg-subtle justify-self-end font-mono text-xs tabular-nums"><bdi>{formatTime(duration)}</bdi></span>
      </div>
    </section>
  );
}

/** m:ss:cc, m:ss or plain seconds (83.5). Arabic-Indic digits are fine. Returns microseconds, or null. */
function parseTime(text: string): number | null {
  const t = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
  if (!t) return null;
  if (!t.includes(':')) {
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) : null;
  }
  const parts = t.split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const [m, s, cs = '0'] = parts;
  return Math.round((Number(m) * 60 + Number(s) + Number(`0.${cs}`)) * 1e6);
}

/** The timecode doubles as a "go to time" field: click it, type a time, press Enter. */
function TimeField({ playhead, disabled }: { playhead: number; disabled: boolean }) {
  const seek = useStudio((s) => s.seek);
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  const commit = () => {
    if (!cancelled.current && draft !== null) {
      const us = parseTime(draft);
      if (us !== null) seek(us);
    }
    setDraft(null);
  };

  if (draft === null) {
    return (
      <button
        id="timecode"
        type="button"
        disabled={disabled}
        data-tip={T.goToTime}
        onClick={() => { cancelled.current = false; setDraft(formatTime(playhead)); }}
        className="text-fg-muted hover:text-fg hover:bg-raised -ms-2 inline-flex h-8 items-center rounded-sm px-2 font-mono text-xs tabular-nums transition-shadow duration-200 ease-standard outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] disabled:cursor-default disabled:hover:bg-transparent"
      >
        <bdi>{formatTime(playhead)}</bdi>
      </button>
    );
  }
  return (
    <input
      id="timecode"
      dir="ltr"
      autoFocus
      inputMode="decimal"
      value={draft}
      aria-label={T.goToTime}
      data-tip="m:ss:cc"
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
        e.stopPropagation();
      }}
      className="bg-canvas text-fg -ms-2 h-8 w-24 rounded-lg px-2 text-center font-mono text-xs tabular-nums outline-none transition-shadow focus:shadow-[0_0_0_2px_var(--color-cyan)]"
    />
  );
}
