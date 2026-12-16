'use client';

import { containScale, findClip, planFrame, projectDuration, type Project } from '@reffect/engine';
import { acquireRenderer, type Renderer, type RendererKind } from '@reffect/engine/host';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { frameStats, reportRenderer } from '../_lib/diagnostics';
import { formatTime, renderPlan, textBox } from '../_lib/render';
import { T } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { Back10Icon, Forward10Icon, MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon, RepeatIcon, SpeakerIcon, SpeakerOffIcon } from './Icons';
import { iconBtn, MEDIA_MIME, sectionCard, sectionLabel } from './ui';

const PREVIEW_WIDTH = 540;
const FOCUS_WIDTH = 810; // a bigger picture when it fills the window
const SNAP_PX = 8; // how close to the centre a drag has to get before it locks on
// The compositor draws with Canvas 2D today. Add 'webgl2' / 'webgl1' here (in front) only together with a WebGL compositor:
// the engine falls back down the chain by itself, but a WebGL context cannot be drawn on with 2D calls.
const PREVIEW_RENDERERS: readonly RendererKind[] = ['2d'];

export function Preview({ className = '' }: { className?: string }) {
  const project = useStudio(selectProject);
  const playhead = useStudio((s) => s.playhead);
  const sources = useStudio((s) => s.sources);
  const playing = useStudio((s) => s.playing);
  const togglePlay = useStudio((s) => s.togglePlay);
  const loop = useStudio((s) => s.loop);
  const toggleLoop = useStudio((s) => s.toggleLoop);
  const skip = useStudio((s) => s.skip);
  const volume = useStudio((s) => s.volume);
  const muteAll = useStudio((s) => s.muteAll);
  const setVolume = useStudio((s) => s.setVolume);
  const toggleMuteAll = useStudio((s) => s.toggleMuteAll);
  const dragMediaId = useStudio((s) => s.dragMediaId);
  const addMediaToTimeline = useStudio((s) => s.addMediaToTimeline);
  const setDragMedia = useStudio((s) => s.setDragMedia);
  const focus = useStudio((s) => s.focus);
  const toggleFocus = useStudio((s) => s.toggleFocus);
  const selection = useStudio((s) => s.selection);
  const updateClip = useStudio((s) => s.updateClip);
  const [over, setOver] = useState(false); // a media item is hovering over the picture
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Renderer | null>(null);

  const { width, height, fps } = project.settings;
  const cw = focus ? FOCUS_WIDTH : PREVIEW_WIDTH;
  const ch = Math.round((cw * height) / width);

  // The selected text or video gets a box you can move, resize and turn. The box may sit outside the frame
  // (that is where an element goes to hide), so it is drawn over the whole preview area, not only the picture.
  const stage = useRef<HTMLDivElement>(null);
  type Live = { clipId: string; x?: number; y?: number; scale?: number; rotation?: number; size?: number; snapX?: boolean; snapY?: boolean };
  const drag = useRef<{ mode: 'move' | 'scale' | 'rotate'; px: number; py: number; cx: number; cy: number; x0: number; y0: number; s0: number; r0: number; size0: number; dist0: number; ang0: number } | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const target = (() => {
    if (selection.length !== 1 || playing) return null;
    const c = findClip(project, selection[0]!)?.clip;
    if (!c || (c.kind !== 'video' && c.kind !== 'text')) return null;
    return playhead >= c.start && playhead < c.start + c.duration ? c : null;
  })();
  const shown = useMemo<Project>(() => {
    if (!live) return project;
    return {
      ...project,
      tracks: project.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => {
          if (c.id !== live.clipId || !('transform' in c)) return c;
          const transform = { ...c.transform, ...(live.x !== undefined && { x: live.x }), ...(live.y !== undefined && { y: live.y }), ...(live.scale !== undefined && { scale: live.scale }), ...(live.rotation !== undefined && { rotation: live.rotation }) };
          return c.kind === 'text' && live.size !== undefined ? { ...c, transform, style: { ...c.style, size: live.size } } : { ...c, transform };
        }),
      })),
    };
  }, [project, live]);

  const begin = (mode: 'move' | 'scale' | 'rotate') => (e: React.PointerEvent<HTMLElement>) => {
    if (!target || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = stage.current!.getBoundingClientRect();
    const t = target.transform;
    const cx = rect.left + (0.5 + t.x) * rect.width;
    const cy = rect.top + (0.5 + t.y) * rect.height;
    drag.current = {
      mode, px: e.clientX, py: e.clientY, cx, cy, x0: t.x, y0: t.y, s0: t.scale, r0: t.rotation,
      size0: target.kind === 'text' ? target.style.size : 0,
      dist0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1,
      ang0: Math.atan2(e.clientY - cy, e.clientX - cx),
    };
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const rect = stage.current?.getBoundingClientRect();
    if (!d || !target || !rect) return;
    if (d.mode === 'move') {
      let x = d.x0 + (e.clientX - d.px) / rect.width;
      let y = d.y0 + (e.clientY - d.py) / rect.height;
      const snapX = !e.altKey && Math.abs(x * rect.width) <= SNAP_PX; // Alt turns snapping off
      const snapY = !e.altKey && Math.abs(y * rect.height) <= SNAP_PX;
      if (snapX) x = 0;
      if (snapY) y = 0;
      setLive({ clipId: target.id, x, y, snapX, snapY });
    } else if (d.mode === 'scale') {
      const ratio = Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.dist0;
      // Text grows by its font size (what the Size field shows); video grows by its scale.
      setLive(target.kind === 'text' ? { clipId: target.id, size: Math.min(0.5, Math.max(0.01, d.size0 * ratio)) } : { clipId: target.id, scale: Math.min(8, Math.max(0.05, d.s0 * ratio)) });
    } else {
      let r = d.r0 + ((Math.atan2(e.clientY - d.cy, e.clientX - d.cx) - d.ang0) * 180) / Math.PI;
      r = ((((r + 180) % 360) + 360) % 360) - 180;
      if (!e.altKey) { const near = Math.round(r / 45) * 45; if (Math.abs(r - near) <= 4) r = near; } // lock to 0, 45, 90...
      setLive({ clipId: target.id, rotation: Math.round(r * 10) / 10 });
    }
  };
  const release = () => {
    const l = live;
    drag.current = null;
    setLive(null);
    if (!l || !target) return;
    const transform = {
      ...(l.x !== undefined && l.x !== target.transform.x && { x: l.x }),
      ...(l.y !== undefined && l.y !== target.transform.y && { y: l.y }),
      ...(l.scale !== undefined && { scale: l.scale }),
      ...(l.rotation !== undefined && l.rotation !== target.transform.rotation && { rotation: l.rotation }),
    };
    const patch = {
      ...(Object.keys(transform).length && { transform }),
      ...(l.size !== undefined && { style: { size: l.size } }),
    };
    if (Object.keys(patch).length) updateClip(l.clipId, patch);
  };

  // The box, in percent of the picture so it follows any preview size.
  const now = target ? { ...target.transform, ...(live ?? {}) } : null;
  // A video is drawn as large as fits the frame without stretching, so its box is that picture, not the whole frame.
  const media = target?.kind === 'video' ? project.media[target.mediaId] : undefined;
  const fit = media?.width && media.height ? containScale(cw, ch, media.width, media.height) : null;
  const size = target?.kind === 'text' ? textBox(target.text, { ...target.style, size: live?.size ?? target.style.size }, ch) : fit && media?.width && media.height ? { w: media.width * fit, h: media.height * fit } : { w: cw, h: ch };
  const box = now ? { cx: (0.5 + (now.x ?? 0)) * 100, cy: (0.5 + (now.y ?? 0)) * 100, w: ((size.w * (now.scale ?? 1)) / cw) * 100, h: ((size.h * (now.scale ?? 1)) / ch) * 100 } : null;
  const outside = !!now && (Math.abs(now.x ?? 0) > 0.5 || Math.abs(now.y ?? 0) > 0.5);

  // Rendering is coalesced: while one frame is being fetched, newer requests only mark "dirty" and
  // the latest state is rendered next. Playback and scrubbing therefore skip frames instead of queueing them.
  const latest = useRef({ project: shown, playhead, sources });
  latest.current = { project: shown, playhead, sources };
  const busy = useRef(false);
  const dirty = useRef(false);
  const render = useCallback(async () => {
    if (busy.current) { if (dirty.current) frameStats.drop(); dirty.current = true; return; } // the request it replaces is never drawn
    busy.current = true;
    try {
      do {
        dirty.current = false;
        const el = canvas.current;
        if (!el) return;
        if (!renderer.current || renderer.current.canvas !== el) {
          renderer.current?.dispose();
          renderer.current = acquireRenderer(el, { prefer: PREVIEW_RENDERERS });
          reportRenderer(renderer.current.state);
        }
        if (renderer.current.kind !== '2d') return;
        const ctx = renderer.current.context as CanvasRenderingContext2D;
        const { project: p, playhead: t, sources: src } = latest.current;
        const started = performance.now();
        let drawn = true;
        await renderPlan(ctx, planFrame(p, t), src, () => { const current = !dirty.current; if (!current) drawn = false; return current; });
        if (drawn) frameStats.record(performance.now() - started);
        else frameStats.drop(); // a newer request replaced this one before it was drawn
      } while (dirty.current);
    } catch {
      /* a failed frame must not stop later ones */
    } finally {
      busy.current = false;
    }
  }, []);
  useEffect(() => { void render(); }, [shown, playhead, sources, render, cw]);
  useEffect(() => () => { renderer.current?.dispose(); renderer.current = null; }, []);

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
        <div ref={stage} className="relative min-h-0 max-w-full flex-1" style={{ aspectRatio: `${width} / ${height}` }}>
          <canvas ref={canvas} id="preview-canvas" width={cw} height={ch} className="size-full bg-black" />
          {live?.snapX && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-y-0 start-1/2 z-10 w-px" />}
          {live?.snapY && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-x-0 top-1/2 z-10 h-px" />}
          {box && (
            <div
              onPointerDown={begin('move')}
              onPointerMove={move}
              onPointerUp={release}
              onPointerCancel={() => { drag.current = null; setLive(null); }}
              onDoubleClick={() => updateClip(target!.id, { transform: { x: 0, y: 0 } })}
              data-tip={T.centerBox}
              className="absolute z-10 cursor-grab touch-none active:cursor-grabbing"
              style={{ left: `${box.cx}%`, top: `${box.cy}%`, width: `${box.w}%`, height: `${box.h}%`, transform: `translate(-50%, -50%) rotate(${now?.rotation ?? 0}deg)` }}
            >
              <span aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1.5px_var(--color-cyan)]" />
              {[['-top-1.5 -left-1.5', 'nwse'], ['-top-1.5 -right-1.5', 'nesw'], ['-bottom-1.5 -left-1.5', 'nesw'], ['-bottom-1.5 -right-1.5', 'nwse']].map(([pos, dir]) => (
                <span key={pos} data-tip={T.resizeBox} onPointerDown={begin('scale')} className={`border-cyan absolute size-3 rounded-[3px] border-2 bg-white ${pos} ${dir === 'nwse' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}`} />
              ))}
              <span aria-hidden className="pointer-events-none absolute -top-6 left-1/2 h-6 w-px -translate-x-1/2 bg-cyan" />
              <span data-tip={T.rotateBox} onPointerDown={begin('rotate')} className="border-cyan absolute -top-8 left-1/2 size-3.5 -translate-x-1/2 cursor-crosshair rounded-full border-2 bg-white" />
            </div>
          )}
          {outside && now && (
            <button
              type="button"
              onClick={() => updateClip(target!.id, { transform: { x: 0, y: 0 } })}
              data-tip={T.centerBox}
              className="bg-cyan text-on-cyan absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap"
              style={{ left: `${Math.min(88, Math.max(12, box!.cx))}%`, top: `${Math.min(94, Math.max(6, box!.cy))}%` }}
            >
              {T.outsideFrame}
            </button>
          )}
          {over && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60 p-6 text-center text-sm">{T.dropToAdd}</div>
          )}
          {duration === 0 && !over && (
            <div className="text-fg-subtle pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-xs">{T.previewEmpty}</div>
          )}
        </div>
      </div>

      <div className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
        <div dir="ltr" className="flex items-center gap-1 justify-self-start font-mono text-xs tabular-nums">
          <TimeField playhead={playhead} disabled={duration === 0} />
          <span className="text-fg-subtle">/</span>
          <bdi className="text-fg-subtle">{formatTime(duration)}</bdi>
        </div>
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
        <div dir="ltr" className="flex items-center gap-1 justify-self-end">
          <button type="button" onClick={toggleMuteAll} aria-pressed={muteAll} aria-label={muteAll ? T.unmuteAll : T.muteAll} data-tip={muteAll ? T.unmuteAll : T.muteAll} className={iconBtn}>
            {muteAll || volume === 0 ? <SpeakerOffIcon size={16} /> : <SpeakerIcon size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muteAll ? 0 : volume}
            aria-label={T.volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            style={{ '--p': `${(muteAll ? 0 : volume) * 100}%` } as React.CSSProperties}
            className="w-20"
          />
        </div>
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
