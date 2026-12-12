'use client';

import { projectDuration, snapToFrame, type Clip, type Id } from '@reffect/engine';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { T } from '../_lib/strings';
import { selectProject, useStudio, type ThumbUrl } from '../_state/studio';
import { MinusIcon, PlusIcon, SplitIcon, TrashIcon } from './Icons';
import { iconBtn, sectionCard, sectionLabel } from './ui';

const RULER_H = 24;
const TRACK_H = 48;
const PAD = 12; // the scroller's horizontal padding
const MIN_CLIP_PX = 6;

const KIND_BG = {
  video: 'bg-track-video/25',
  audio: 'bg-track-audio/35',
  text: 'bg-track-text/40',
  effect: 'bg-track-effect/40',
} as const;

export function Timeline({ className = '' }: { className?: string }) {
  const project = useStudio(selectProject);
  const selection = useStudio((s) => s.selection);
  const pps = useStudio((s) => s.pxPerSecond);
  const thumbs = useStudio((s) => s.thumbs);
  const { seek, select, run, zoom, splitAtPlayhead, deleteSelected } = useStudio.getState();

  const scroller = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const fps = project.settings.fps;
  const duration = projectDuration(project);
  const contentW = Math.max(duration / 1e6 + 6, 12) * pps;

  // Keep the playhead on screen (playback, arrow keys, imports) without re-rendering the whole
  // timeline on every frame: this listens to the store directly.
  useEffect(
    () =>
      useStudio.subscribe((s, prev) => {
        if (s.playhead === prev.playhead && s.pxPerSecond === prev.pxPerSecond) return;
        const el = scroller.current;
        if (!el) return;
        const px = (s.playhead / 1e6) * s.pxPerSecond + PAD;
        if (px < el.scrollLeft + PAD || px > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, px - el.clientWidth * 0.1);
      }),
    [],
  );

  const seekFrom = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - rect.left) / pps) * 1e6);
  };

  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * pps >= 72) ?? 600;
  const ticks: number[] = [];
  for (let s = 0; s <= contentW / pps; s += step) ticks.push(s);

  const tracks = [...project.tracks].reverse(); // the top track is drawn on top

  return (
    <section className={`${sectionCard} ${className}`} aria-label={T.timeline}>
      <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
        <h2 className={sectionLabel}>{T.timeline}</h2>
        <div className="ms-3 flex items-center gap-0.5">
          <button type="button" aria-label={T.split} title={`${T.split} (S)`} onClick={splitAtPlayhead} className={iconBtn}><SplitIcon /></button>
          <button type="button" aria-label={T.delete} title={`${T.delete} (Delete)`} disabled={!selection} onClick={deleteSelected} className={iconBtn}><TrashIcon /></button>
        </div>
        <div className="ms-auto flex items-center gap-0.5">
          <button type="button" aria-label={T.zoomOut} title={`${T.zoomOut} (-)`} onClick={() => zoom(0.8)} className={iconBtn}><MinusIcon /></button>
          <button type="button" aria-label={T.zoomIn} title={`${T.zoomIn} (+)`} onClick={() => zoom(1.25)} className={iconBtn}><PlusIcon /></button>
        </div>
      </div>

      <div ref={scroller} id="timeline-scroller" className="min-h-0 flex-1 overflow-auto px-3 pb-3">
        <div className="relative" style={{ width: contentW }}>
          {/* ruler: press and drag to scrub */}
          <div
            id="ruler"
            className="bg-panel sticky top-0 z-10 cursor-col-resize touch-none select-none"
            style={{ height: RULER_H }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrubbing.current = true; seekFrom(e); }}
            onPointerMove={(e) => { if (scrubbing.current) seekFrom(e); }}
            onPointerUp={() => { scrubbing.current = false; }}
            onPointerCancel={() => { scrubbing.current = false; }}
          >
            {ticks.map((s) => (
              <span key={s} className="text-fg-subtle absolute top-0 h-full border-s border-white/10 ps-1.5 pt-1 text-[10px] leading-none tabular-nums" style={{ left: s * pps }}>
                {s % 60 === 0 ? `${s / 60}m` : `${s % 60}s`}
              </span>
            ))}
          </div>

          <div className="flex flex-col gap-1 pt-1">
            {tracks.length === 0 && <div className="text-fg-subtle px-1 py-3 text-xs">Your clips appear here.</div>}
            {tracks.map((track) => (
              <div key={track.id} className="relative rounded-sm bg-white/[0.04]" style={{ height: TRACK_H }} onPointerDown={() => select(null)}>
                {track.clips.map((clip) => (
                  <ClipView
                    key={clip.id}
                    clip={clip}
                    pps={pps}
                    selected={clip.id === selection}
                    thumbs={thumbs}
                    label={clip.kind === 'text' ? clip.text : clip.kind === 'effect' ? clip.effect : project.media[clip.mediaId]?.name ?? ''}
                    aspect={mediaAspect(project.media[(clip as { mediaId?: Id }).mediaId ?? ''])}
                    onSelect={() => select(clip.id)}
                    onMove={(start) => {
                      const to = snapToFrame(Math.max(0, start), fps);
                      if (to !== clip.start) run({ type: 'moveClip', clipId: clip.id, start: to });
                    }}
                    onTrim={(edge, at) => {
                      const to = snapToFrame(Math.max(0, at), fps);
                      if (to !== (edge === 'start' ? clip.start : clip.start + clip.duration)) run({ type: 'trimClip', clipId: clip.id, edge, to });
                    }}
                  />
                ))}
              </div>
            ))}
          </div>

          <Playhead />
        </div>
      </div>
    </section>
  );
}

/** Its own component, so playback re-renders only this line and not the whole timeline. */
function Playhead() {
  const playhead = useStudio((s) => s.playhead);
  const pps = useStudio((s) => s.pxPerSecond);
  return (
    <div id="playhead" className="bg-amber pointer-events-none absolute inset-y-0 z-20 w-0.5 -translate-x-1/2" style={{ left: (playhead / 1e6) * pps }}>
      <span className="bg-amber absolute top-0 left-1/2 size-2.5 -translate-x-1/2 rounded-b-full" />
    </div>
  );
}

function mediaAspect(m?: { width: number | null; height: number | null }): number {
  return m?.width && m?.height ? m.width / m.height : 9 / 16;
}

type Mode = 'move' | 'trimStart' | 'trimEnd';

function ClipView(props: {
  clip: Clip;
  pps: number;
  selected: boolean;
  thumbs: Record<Id, ThumbUrl[]>;
  label: string;
  aspect: number;
  onSelect(): void;
  onMove(start: number): void;
  onTrim(edge: 'start' | 'end', at: number): void;
}) {
  const { clip, pps, selected, thumbs, label, aspect } = props;
  const drag = useRef<{ mode: Mode; startX: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ mode: Mode; dx: number } | null>(null);

  const begin = (mode: Mode) => (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, startX: e.clientX, moved: false };
    props.onSelect();
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 3) d.moved = true;
    if (d.moved) setLive({ mode: d.mode, dx });
  };
  const end = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    setLive(null);
    if (!d?.moved) return;
    const dUs = Math.round(((e.clientX - d.startX) / pps) * 1e6);
    if (d.mode === 'move') props.onMove(clip.start + dUs);
    else if (d.mode === 'trimStart') props.onTrim('start', clip.start + dUs);
    else props.onTrim('end', clip.start + clip.duration + dUs);
  };

  const dx = live?.dx ?? 0;
  let left = (clip.start / 1e6) * pps;
  let width = (clip.duration / 1e6) * pps;
  if (live?.mode === 'move') left += dx;
  if (live?.mode === 'trimStart') { left += dx; width -= dx; }
  if (live?.mode === 'trimEnd') width += dx;
  width = Math.max(MIN_CLIP_PX, width);

  const tileW = Math.max(12, TRACK_H * aspect);
  const list = clip.kind === 'video' ? thumbs[clip.mediaId] : undefined;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      data-clip={clip.id}
      onPointerDown={begin('move')}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      className={`group absolute inset-y-0 touch-none overflow-hidden rounded-sm transition-shadow duration-150 select-none ${KIND_BG[clip.kind]} ${
        selected ? 'shadow-[0_0_0_2px_var(--color-cyan)]' : 'hover:shadow-[0_0_0_1px_rgb(255_255_255/0.25)]'
      } ${live ? 'z-10 cursor-grabbing opacity-90' : 'cursor-grab'}`}
      style={{ left, width }}
    >
      {list && list.length > 0 && <Strip clip={clip as Extract<Clip, { kind: 'video' }>} list={list} tileW={tileW} widthPx={width} pps={pps} />}
      <span className="pointer-events-none absolute inset-x-2 top-1.5 truncate text-[10px] leading-none font-medium text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)]">{label}</span>
      {/* trim handles */}
      {(['trimStart', 'trimEnd'] as const).map((m) => (
        <span
          key={m}
          data-handle={m}
          onPointerDown={begin(m)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          className={`absolute inset-y-0 z-10 w-3 cursor-ew-resize touch-none ${m === 'trimStart' ? 'start-0' : 'end-0'}`}
        >
          <span className={`absolute inset-y-1.5 w-1 rounded-full bg-white/0 transition-colors group-hover:bg-white/70 ${selected ? 'bg-white/90' : ''} ${m === 'trimStart' ? 'start-1' : 'end-1'}`} />
        </span>
      ))}
    </div>
  );
}

function Strip({ clip, list, tileW, widthPx, pps }: { clip: Extract<Clip, { kind: 'video' }>; list: ThumbUrl[]; tileW: number; widthPx: number; pps: number }) {
  const n = Math.min(300, Math.max(1, Math.ceil(widthPx / tileW)));
  return (
    <div className="pointer-events-none absolute inset-0 flex">
      {Array.from({ length: n }, (_, i) => {
        const t = clip.sourceStart + (((i * tileW) / pps) * 1e6) * clip.speed;
        let pick = list[0]!;
        for (const th of list) { if (th.timeUs <= t) pick = th; else break; }
        // eslint-disable-next-line @next/next/no-img-element
        return <img key={i} src={pick.url} alt="" draggable={false} style={{ width: tileW }} className="h-full shrink-0 object-cover opacity-90" />;
      })}
    </div>
  );
}
