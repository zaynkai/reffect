'use client';

import { projectDuration, snapToFrame, type Clip, type Id, type TrackColor } from '@reffect/engine';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { formatTime } from '../_lib/render';
import { PEAKS_PER_SECOND } from '../_lib/audio';
import { newId } from '../_lib/id';
import { trySnap } from '../_lib/snap';
import { T } from '../_lib/strings';
import { selectProject, useStudio, type ThumbUrl } from '../_state/studio';
import { FilmIcon, MinusIcon, MusicIcon, PlusIcon, SparklesIcon, SpeakerIcon, SpeakerOffIcon, TextIcon, SplitIcon, TrashIcon, RippleIcon } from './Icons';
import { SnapControl } from './SnapControl';
import { ZoomControl } from './ZoomControl';
import { iconBtn, MEDIA_MIME, sectionCard, sectionLabel } from './ui';

const RULER_H = 24;
const TRACK_H = 48;
const PAD = 12; // the scroller's horizontal padding
const MIN_CLIP_PX = 6;
// Ruler steps in seconds, from 10 ms up to 10 min. The finest step that still fits a label wins.
const STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const MINOR_PER_STEP = 5;

/** The free start closest to `want` for a clip of length `d` among `clips`: dropped on a neighbour, it slides to the nearest gap. */
function nearestFree(clips: Clip[], want: number, d: number): number {
  const free = (at: number) => at >= 0 && clips.every((c) => at >= c.start + c.duration || at + d <= c.start);
  if (free(want)) return want;
  const options = [0, ...clips.flatMap((c) => [c.start + c.duration, c.start - d])].filter(free);
  return options.reduce((best, at) => (Math.abs(at - want) < Math.abs(best - want) ? at : best), options[0] ?? want);
}

const TRACK_ICON = { video: FilmIcon, audio: MusicIcon, text: TextIcon, effect: SparklesIcon } as const;

/** How far a clip's edges may still grow, from its media length (text and effects have no limit). */
function extendRoom(c: Clip, mediaDuration: number | null | undefined): { before: number; after: number } {
  if (c.kind === 'video' || c.kind === 'audio') {
    return {
      before: Math.floor(c.sourceStart / c.speed),
      after: mediaDuration == null ? Infinity : Math.max(0, Math.floor((mediaDuration - c.sourceStart) / c.speed) - c.duration),
    };
  }
  return { before: Infinity, after: Infinity };
}

/** Touching clips that are the two (and only) selected clips: that is when the shared cut is offered. */
function junctionsOf(clips: Clip[], selection: Id[]): [Clip, Clip][] {
  if (selection.length !== 2) return [];
  const sorted = [...clips].sort((x, y) => x.start - y.start);
  const out: [Clip, Clip][] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (a.start + a.duration === b.start && selection.includes(a.id) && selection.includes(b.id)) out.push([a, b]);
  }
  return out;
}

/** How far a clip may travel: neighbours on its track and the length of its media are hard walls. */
interface Limits { prevEnd: number; nextStart: number; minTrimStart: number; maxTrimEnd: number; touchPrev: boolean; touchNext: boolean }

function limitsOf(clip: Clip, clips: Clip[], mediaDuration: number | null | undefined): Limits {
  let prevEnd = 0;
  let nextStart = Infinity;
  let touchPrev = false;
  let touchNext = false;
  for (const c of clips) {
    if (c.id === clip.id) continue;
    if (c.start + c.duration === clip.start) touchPrev = true;
    if (c.start === clip.start + clip.duration) touchNext = true;
    if (c.start + c.duration <= clip.start) prevEnd = Math.max(prevEnd, c.start + c.duration);
    else if (c.start >= clip.start + clip.duration) nextStart = Math.min(nextStart, c.start);
  }
  let minTrimStart = prevEnd;
  let maxTrimEnd = nextStart;
  if (clip.kind === 'video' || clip.kind === 'audio') {
    minTrimStart = Math.max(minTrimStart, clip.start - Math.floor(clip.sourceStart / clip.speed));
    if (mediaDuration != null) maxTrimEnd = Math.min(maxTrimEnd, clip.start + Math.floor((mediaDuration - clip.sourceStart) / clip.speed));
  }
  return { prevEnd, nextStart, minTrimStart, maxTrimEnd, touchPrev, touchNext };
}

/** The logo's three colours. A track tints its clips with one; unset tracks take them in turn. */
const PALETTE: TrackColor[] = ['cyan', 'amber', 'crimson'];
const TINT = { cyan: 'bg-cyan/30', amber: 'bg-amber/35', crimson: 'bg-crimson/30' } as const;
const BAR = { cyan: 'bg-cyan', amber: 'bg-amber', crimson: 'bg-crimson' } as const;
const INK = { cyan: 'text-cyan', amber: 'text-amber', crimson: 'text-crimson' } as const;
const COLOR_VAR = { cyan: 'var(--color-cyan)', amber: 'var(--color-amber)', crimson: 'var(--color-crimson)' } as const;
const trackColorOf = (t: { color?: TrackColor }, index: number): TrackColor => t.color ?? PALETTE[index % PALETTE.length]!;

/** scrollLeft counts from the start edge in both directions: 0 at the start, growing towards the end. */
/**
 * Time runs left to right in every language, like the transport buttons and the timecode beside the picture.
 * The panels and labels around the timeline still follow the language. (Flip to true to let time run right to left.)
 */
const TIME_RTL = false;
const scrollPos = (el: HTMLElement, rtl: boolean) => (rtl ? -el.scrollLeft : el.scrollLeft);
const setScrollPos = (el: HTMLElement, v: number, rtl: boolean) => { el.scrollLeft = rtl ? -v : v; };
/** Distance of a pointer from the start edge of an element: the time axis begins on the right in RTL. */
const fromStart = (clientX: number, rect: DOMRect, rtl: boolean) => (rtl ? rect.right - clientX : clientX - rect.left);

const KIND_BG = {
  video: 'bg-track-video/25',
  audio: 'bg-track-audio/35',
  text: 'bg-track-text/40',
  effect: 'bg-track-effect/40',
} as const;

export function Timeline({ className = '', onPick }: { className?: string; onPick?: () => void }) {
  const project = useStudio(selectProject);
  const selection = useStudio((s) => s.selection);
  const pps = useStudio((s) => s.pxPerSecond);
  const thumbs = useStudio((s) => s.thumbs);
  const dragMediaId = useStudio((s) => s.dragMediaId);
  const peaks = useStudio((s) => s.peaks);
  const ripple = useStudio((s) => s.ripple);
  const toggleRipple = useStudio((s) => s.toggleRipple);
  const { seek, select, run, zoom, setZoom, splitAtPlayhead, deleteSelected, addMediaToTimeline, setDragMedia } = useStudio.getState();

  const scroller = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const [dropping, setDropping] = useState(false); // a media item is hovering over the timeline
  const [joint, setJoint] = useState<{ leftId: Id; rightId: Id; to: number; limited: boolean } | null>(null); // live position of a shared cut
  const [edges, setEdges] = useState({ left: false, right: false }); // is there more timeline beyond each side?
  const [laneHint, setLaneHint] = useState<string | null>(null); // the lane (or 'new-top' / 'new-bottom') a dragged clip would land on
  const [scrollTop, setScrollTop] = useState(0);
  const [guide, setGuide] = useState<number | null>(null); // the line a dragged edge is caught on
  const content = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<{ x0: number; y0: number; base: Id[]; active: boolean } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [reorder, setReorder] = useState<{ from: number; to: number } | null>(null); // a track label being dragged to a new layer
  const anchorX = useRef<number | null>(null); // zoom anchor (px from the scroller's left) when the cursor drives the zoom
  const fps = project.settings.fps;
  const rtl = TIME_RTL;
  const rtlRef = useRef(rtl);
  rtlRef.current = rtl;
  const duration = projectDuration(project);
  const contentW = Math.max(duration / 1e6 + 6, 12) * pps;

  // Keep the playhead on screen (playback, arrow keys, imports) without re-rendering the whole
  // timeline on every frame: this listens to the store directly.
  useEffect(
    () =>
      useStudio.subscribe((s, prev) => {
        if (s.playhead === prev.playhead) return;
        const el = scroller.current;
        if (!el) return;
        const px = (s.playhead / 1e6) * s.pxPerSecond + PAD;
        const pos = scrollPos(el, rtlRef.current);
        if (px < pos + PAD || px > pos + el.clientWidth - 40) setScrollPos(el, Math.max(0, px - el.clientWidth * 0.1), rtlRef.current);
      }),
    [],
  );

  // Zoom around the playhead (or the view's centre when it is off screen) and never past the content edge.
  const lastScroll = useRef(0);
  const prevPps = useRef(pps);
  useLayoutEffect(() => {
    const el = scroller.current;
    const old = prevPps.current;
    prevPps.current = pps;
    if (!el || old === pps) return;
    const override = anchorX.current;
    anchorX.current = null;
    const head = useStudio.getState().playhead / 1e6;
    const headX = head * old + PAD - lastScroll.current;
    const headVisible = headX >= 0 && headX <= el.clientWidth;
    const x = override ?? (headVisible ? headX : el.clientWidth / 2);
    const t = override === null && headVisible ? head : (lastScroll.current + x - PAD) / old;
    setScrollPos(el, Math.min(Math.max(0, t * pps + PAD - x), Math.max(0, el.scrollWidth - el.clientWidth)), rtlRef.current);
    lastScroll.current = scrollPos(el, rtlRef.current);
  }, [pps]);

  // Ctrl+wheel (and trackpad pinch) zooms around the cursor; a plain wheel scrolls sideways.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        anchorX.current = fromStart(e.clientX, el.getBoundingClientRect(), rtlRef.current);
        const { pxPerSecond, setZoom: set } = useStudio.getState();
        set(pxPerSecond * Math.exp(-e.deltaY * 0.0025));
      } else if (e.deltaX === 0 && e.deltaY !== 0 && el.scrollHeight <= el.clientHeight + 1) {
        setScrollPos(el, scrollPos(el, rtlRef.current) + e.deltaY, rtlRef.current);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const fit = () => {
    const el = scroller.current;
    if (!el || duration === 0) return;
    setZoom((el.clientWidth - PAD * 2) / (duration / 1e6 + 6));
    setScrollPos(el, 0, rtlRef.current);
  };

  const updateEdges = () => {
    const el = scroller.current;
    if (!el) return;
    const left = scrollPos(el, rtlRef.current) > 1; // more beyond the start edge
    const right = scrollPos(el, rtlRef.current) + el.clientWidth < el.scrollWidth - 1; // more beyond the end edge
    setEdges((p) => (p.left === left && p.right === right ? p : { left, right }));
  };
  useLayoutEffect(updateEdges, [contentW, pps]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commitJoint = (a: Clip, b: Clip, to: number) => {
    const cutAt = a.start + a.duration;
    const trimA = { type: 'trimClip', clipId: a.id, edge: 'end', to } as const;
    const trimB = { type: 'trimClip', clipId: b.id, edge: 'start', to } as const;
    run(to > cutAt ? [trimB, trimA] : [trimA, trimB]); // shrink one side first so they never overlap
  };
  const selectClip = (id: Id, mode: 'replace' | 'toggle' | 'keep') => {
    if (mode === 'toggle') select(id, true);
    else if (mode === 'replace' || !useStudio.getState().selection.includes(id)) select(id); // 'keep': a right-click inside a selection leaves it whole
    if (mode !== 'keep') onPick?.(); // picking a clip opens its Nodes
  };
  const openClipMenu = (clip: Clip, x: number, y: number, atUs: number) => {
    const { playhead, seek: go, openMenu } = useStudio.getState();
    const clipEnd = clip.start + clip.duration;
    openMenu(x, y, [
      { label: T.splitHere, disabled: !(atUs > clip.start && atUs < clipEnd), onSelect: () => { go(atUs); splitAtPlayhead(); } },
      { label: T.split, hint: 'S', disabled: !(playhead > clip.start && playhead < clipEnd), onSelect: splitAtPlayhead },
      ...(clip.kind === 'video' || clip.kind === 'audio'
        ? [
            'separator' as const,
            ...(clip.kind === 'video' && project.media[clip.mediaId]?.hasAudio ? [{ label: T.extractAudio, onSelect: () => useStudio.getState().extractAudio(clip.id) }] : []),
            ...(project.media[clip.mediaId]?.hasAudio ? [{ label: clip.muted ? T.unmute : T.mute, onSelect: () => useStudio.getState().updateClip(clip.id, { muted: !clip.muted }) }] : []),
          ]
        : []),
      'separator',
      { label: T.moveUp, onSelect: () => moveLane(clip, 'up') },
      { label: T.moveDown, onSelect: () => moveLane(clip, 'down') },
      'separator',
      { label: T.copy, hint: 'Ctrl+C', onSelect: useStudio.getState().copy },
      { label: T.cut, hint: 'Ctrl+X', onSelect: useStudio.getState().cut },
      { label: T.paste, hint: 'Ctrl+V', disabled: !useStudio.getState().clipboard, onSelect: useStudio.getState().paste },
      { label: T.duplicate, hint: 'Ctrl+D', onSelect: useStudio.getState().duplicate },
      'separator',
      { label: T.delete, hint: 'Del', danger: true, onSelect: () => deleteSelected() },
    ]);
  };
  const kindName = (k: Clip['kind']) => (k === 'video' ? T.kindVideo : k === 'audio' ? T.kindAudio : k === 'text' ? T.kindText : T.kindEffect);
  const trackLabel = (t: (typeof project.tracks)[number]) => t.name?.trim() || `${kindName(t.kind)} ${project.tracks.filter((x) => x.kind === t.kind).indexOf(t) + 1}`;

  // One place decides what moving a clip to another lane means; the drag and the menu both use it.
  const moveClipTo = (clip: Clip, from: Id, start: number, target: string) => {
    if (target === from) { if (start !== clip.start) run({ type: 'moveClip', clipId: clip.id, start }); return; }
    if (target === 'new-top' || target === 'new-bottom') {
      const trackId = newId();
      run([{ type: 'addTrack', trackId, kind: clip.kind, index: target === 'new-top' ? project.tracks.length : 0 }, { type: 'moveClip', clipId: clip.id, start, trackId }]);
      return;
    }
    run({ type: 'moveClip', clipId: clip.id, start, trackId: target });
  };
  const moveLane = (clip: Clip, dir: 'up' | 'down') => {
    const at = project.tracks.findIndex((t) => t.clips.some((c) => c.id === clip.id));
    if (at < 0) return;
    const step = dir === 'up' ? 1 : -1;
    let j = at + step;
    while (j >= 0 && j < project.tracks.length && project.tracks[j]!.kind !== clip.kind) j += step; // lanes of other kinds are skipped
    const lane = project.tracks[j];
    if (lane) { moveClipTo(clip, project.tracks[at]!.id, nearestFree(lane.clips, clip.start, clip.duration), lane.id); return; }
    const trackId = newId();
    run([{ type: 'addTrack', trackId, kind: clip.kind, index: dir === 'up' ? at + 1 : at }, { type: 'moveClip', clipId: clip.id, start: clip.start, trackId }]);
  };
  const mediaDur = (c: Clip) => project.media[(c as { mediaId?: Id }).mediaId ?? '']?.durationUs;

  const seekFrom = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seek((fromStart(e.clientX, rect, rtl) / pps) * 1e6);
  };

  const step = STEPS.find((s) => s * pps >= 72) ?? 600;
  const ticks = Array.from({ length: Math.floor(contentW / pps / step) + 1 }, (_, i) => i);
  const minorPx = (step * pps) / MINOR_PER_STEP;

  const tracks = [...project.tracks].reverse(); // the top track is drawn on top
  const noClips = tracks.every((t) => t.clips.length === 0);

  // A dropped item always lands right after the last clip, so the ghost shows exactly that spot.
  const dragDur = dragMediaId ? project.media[dragMediaId]?.durationUs ?? 0 : 0;
  const ghostStart = dropping && dragDur ? Math.max(0, ...(project.tracks.find((t) => t.kind === (dragMediaId && project.media[dragMediaId]?.kind === 'audio' ? 'audio' : 'video'))?.clips ?? []).map((c) => c.start + c.duration)) : null;

  return (
    <section className={`${sectionCard} ${className}`} aria-label={T.timeline}>
      <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
        <h2 className={sectionLabel}>{T.timeline}</h2>
        <div className="ms-3 flex items-center gap-0.5">
          <button type="button" aria-label={T.split} data-tip={`${T.split} (S)`} onClick={splitAtPlayhead} className={iconBtn}><SplitIcon /></button>
          <button type="button" aria-label={T.delete} data-tip={`${T.delete} (Delete)`} disabled={selection.length === 0} onClick={() => deleteSelected()} className={iconBtn}><TrashIcon /></button>
          <button type="button" aria-label={T.ripple} aria-pressed={ripple} data-tip={`${T.ripple} · ${T.rippleHint}`} onClick={toggleRipple} className={ripple ? 'bg-raised text-cyan inline-flex size-8 shrink-0 items-center justify-center rounded-sm outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]' : iconBtn}><RippleIcon /></button>
          <SnapControl />
        </div>
        <div className="ms-auto flex items-center gap-0.5">
          <button type="button" aria-label={T.zoomOut} data-tip={`${T.zoomOut} (-)`} onClick={() => zoom(0.8)} className={iconBtn}><MinusIcon /></button>
          <ZoomControl onFit={fit} />
          <button type="button" aria-label={T.zoomIn} data-tip={`${T.zoomIn} (+)`} onClick={() => zoom(1.25)} className={iconBtn}><PlusIcon /></button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
      {!noClips && (
        <div className="relative w-28 shrink-0 overflow-hidden ps-3">
          <div className="relative flex flex-col gap-1" style={{ transform: `translateY(${-scrollTop}px)`, paddingTop: RULER_H + 4 }}>
            {tracks.map((track, index) => (
              <TrackHeader
                key={track.id}
                track={track}
                label={trackLabel(track)}
                index={index}
                count={tracks.length}
                color={trackColorOf(track, project.tracks.indexOf(track))}
                onReorder={setReorder}
              />
            ))}
            {reorder && reorder.from !== reorder.to && (
              <span aria-hidden className="bg-cyan pointer-events-none absolute inset-x-0 z-30 h-0.5" style={{ top: RULER_H + 4 + (reorder.to > reorder.from ? (reorder.to + 1) * (TRACK_H + 4) - 3 : reorder.to * (TRACK_H + 4) - 3) }} />
            )}
          </div>
        </div>
      )}
      <div className="relative min-h-0 min-w-0 flex-1">
      <div ref={scroller} id="timeline-scroller" dir={TIME_RTL ? 'rtl' : 'ltr'} onContextMenu={(e) => { e.preventDefault(); useStudio.getState().openMenu(e.clientX, e.clientY, [{ label: T.paste, hint: 'Ctrl+V', disabled: !useStudio.getState().clipboard, onSelect: useStudio.getState().paste }, { label: T.selectAll, hint: 'Ctrl+A', onSelect: useStudio.getState().selectAll }, 'separator', { label: T.fit, onSelect: fit }]); }} onScroll={(e) => { lastScroll.current = scrollPos(e.currentTarget, rtlRef.current); setScrollTop(e.currentTarget.scrollTop); updateEdges(); }} className="absolute inset-0 overflow-auto px-3 pb-1.5">
        <div
          ref={content}
          className="relative min-w-full"
          style={{ width: contentW }}
          onPointerDown={(e) => {
            // Press on empty space and drag: a rectangle that selects every clip it touches.
            if (e.button !== 0 || noClips || (e.target as Element).closest('[data-clip],[data-joint],[data-handle],#ruler')) return;
            const additive = e.shiftKey || e.ctrlKey || e.metaKey;
            if (!additive) select(null);
            const box = e.currentTarget.getBoundingClientRect();
            marqueeRef.current = { x0: e.clientX - box.left, y0: e.clientY - box.top, base: additive ? useStudio.getState().selection : [], active: false };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const m = marqueeRef.current;
            if (!m) return;
            const box = e.currentTarget.getBoundingClientRect();
            const x1 = e.clientX - box.left;
            const y1 = e.clientY - box.top;
            if (!m.active && Math.hypot(x1 - m.x0, y1 - m.y0) < 4) return; // a plain click is not a rectangle
            m.active = true;
            setMarquee({ x0: m.x0, y0: m.y0, x1, y1 });
            const [l, r] = [Math.min(m.x0, x1), Math.max(m.x0, x1)];
            const [t, b] = [Math.min(m.y0, y1), Math.max(m.y0, y1)];
            const hit: Id[] = [];
            tracks.forEach((track, i) => {
              const top = RULER_H + 4 + i * (TRACK_H + 4);
              if (top > b || top + TRACK_H < t) return;
              for (const c of track.clips) if ((c.start / 1e6) * pps <= r && ((c.start + c.duration) / 1e6) * pps >= l) hit.push(c.id);
            });
            useStudio.setState({ selection: [...new Set([...m.base, ...hit])] });
          }}
          onPointerUp={() => { marqueeRef.current = null; setMarquee(null); }}
          onPointerCancel={() => { marqueeRef.current = null; setMarquee(null); }}
          onDragOver={(e) => {
            if (!dragMediaId) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setDropping(true);
          }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }}
          onDrop={(e) => {
            const id = e.dataTransfer.getData(MEDIA_MIME) || dragMediaId;
            if (!id) return;
            e.preventDefault();
            e.stopPropagation();
            addMediaToTimeline(id);
            setDropping(false);
            setDragMedia(null);
          }}
        >
          {/* ruler: press and drag to scrub */}
          <div
            id="ruler"
            className="bg-bg sticky top-0 z-10 cursor-col-resize touch-none select-none"
            style={{ height: RULER_H }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrubbing.current = true; seekFrom(e); }}
            onPointerMove={(e) => { if (scrubbing.current) seekFrom(e); }}
            onPointerUp={() => { scrubbing.current = false; }}
            onPointerCancel={() => { scrubbing.current = false; }}
          >
            {/* minor ticks: one cheap gradient instead of thousands of elements */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5"
              style={{ backgroundImage: `repeating-linear-gradient(to ${rtl ? 'left' : 'right'}, rgb(255 255 255 / 0.14) 0, rgb(255 255 255 / 0.14) 1px, transparent 1px, transparent ${minorPx}px)` }}
            />
            {ticks.map((i) => (
              <span key={i} className="text-fg-subtle absolute top-0 h-full border-s border-white/15 ps-1.5 pt-1 text-[10px] leading-none whitespace-nowrap tabular-nums" style={{ insetInlineStart: i * step * pps }}>
                <bdi>{formatTime(Math.round(i * step * 1e6))}</bdi>
              </span>
            ))}
          </div>

          <div className="flex flex-col gap-1 pt-1">
            {noClips && (
              <div className={`flex items-center justify-center gap-2 rounded-sm border border-dashed text-xs ${dropping ? 'border-cyan bg-cyan/10 text-fg' : 'border-line-strong text-fg-subtle'}`} style={{ height: TRACK_H }}>
                <PlusIcon size={14} />
                {T.timelineGuide}
              </div>
            )}
            {!noClips && tracks.map((track) => (
              <div key={track.id} data-lane={track.id} data-kind={track.kind} className={`relative rounded-sm bg-white/[0.04] ${laneHint === track.id ? 'shadow-[inset_0_0_0_2px_var(--color-cyan)]' : ''}`} style={{ height: TRACK_H }} onPointerDown={(e) => { if (!(e.shiftKey || e.ctrlKey || e.metaKey)) select(null); }}>
                {track.clips.map((clip) => (
                  <ClipView
                    key={clip.id}
                    clip={clip}
                    pps={pps}
                    selected={selection.includes(clip.id)}
                    thumbs={thumbs}
                    label={clip.kind === 'text' ? clip.text : clip.kind === 'effect' ? clip.effect : project.media[clip.mediaId]?.name ?? ''}
                    aspect={mediaAspect(project.media[(clip as { mediaId?: Id }).mediaId ?? ''])}
                    fps={fps}
                    edgeOverride={joint?.leftId === clip.id ? { edge: 'end', to: joint.to, limited: joint.limited } : joint?.rightId === clip.id ? { edge: 'start', to: joint.to, limited: joint.limited } : undefined}
                    onContext={(x, y, at) => openClipMenu(clip, x, y, at)}
                    limits={limitsOf(clip, track.clips, project.media[(clip as { mediaId?: Id }).mediaId ?? '']?.durationUs)}
                    onSelect={(mode) => selectClip(clip.id, mode)}
                    peaks={'mediaId' in clip ? peaks[clip.mediaId] : undefined}
                    hasAudio={'mediaId' in clip && !!project.media[clip.mediaId]?.hasAudio}
                    tint={trackColorOf(track, project.tracks.indexOf(track))}
                    ownTrackId={track.id}
                    allTracks={project.tracks}
                    onLaneHint={setLaneHint}
                    onGuide={setGuide}
                    onMoveTo={(to, target) => moveClipTo(clip, track.id, to, target)}
                    onTrim={(edge, to) => {
                      if (to !== (edge === 'start' ? clip.start : clip.start + clip.duration)) run({ type: 'trimClip', clipId: clip.id, edge, to });
                    }}
                  />
                ))}
                {junctionsOf(track.clips, selection).map(([a, b]) => (
                  <Joint key={`${a.id}:${b.id}`} a={a} b={b} pps={pps} fps={fps} onGuide={setGuide} roomA={extendRoom(a, mediaDur(a))} roomB={extendRoom(b, mediaDur(b))} live={joint?.leftId === a.id ? joint : null} onLive={setJoint} onCommit={commitJoint} />
                ))}
              </div>
            ))}
          </div>

          {laneHint === 'new-top' && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-x-0 z-20 h-0.5" style={{ top: RULER_H + 2 }} />}
          {laneHint === 'new-bottom' && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-x-0 z-20 h-0.5" style={{ top: RULER_H + 4 + tracks.length * (TRACK_H + 4) - 2 }} />}
          {ghostStart !== null && !noClips && (
            <div className="bg-cyan/20 pointer-events-none absolute z-10 rounded-sm shadow-[inset_0_0_0_2px_var(--color-cyan)]" style={{ insetInlineStart: (ghostStart / 1e6) * pps, width: (dragDur / 1e6) * pps, top: RULER_H + 4, height: TRACK_H }} />
          )}
          {!noClips && <Playhead />}
          {guide !== null && <span aria-hidden className="bg-cyan pointer-events-none absolute inset-y-0 z-20 w-px" style={{ insetInlineStart: (guide / 1e6) * pps }} />}
          {marquee && <span aria-hidden className="bg-cyan/10 pointer-events-none absolute z-30 shadow-[inset_0_0_0_1px_var(--color-cyan)]" style={{ left: Math.min(marquee.x0, marquee.x1), top: Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }} />}
        </div>
      </div>
      {/* edge fades: only on the sides that still have timeline beyond them */}
      <span aria-hidden className={`from-bg pointer-events-none absolute top-0 bottom-2.5 left-0 z-30 w-14 bg-linear-to-r to-transparent transition-opacity duration-150 ${(rtl ? edges.right : edges.left) ? 'opacity-100' : 'opacity-0'}`} />
      <span aria-hidden className={`from-bg pointer-events-none absolute top-0 right-0 bottom-2.5 z-30 w-14 bg-linear-to-l to-transparent transition-opacity duration-150 ${(rtl ? edges.left : edges.right) ? 'opacity-100' : 'opacity-0'}`} />
      </div>
      </div>
    </section>
  );
}

/** Its own component, so playback re-renders only this line and not the whole timeline. */
function Playhead() {
  const rtl = TIME_RTL;
  const playhead = useStudio((s) => s.playhead);
  const pps = useStudio((s) => s.pxPerSecond);
  return (
    <div id="playhead" className={`bg-amber pointer-events-none absolute inset-y-0 z-20 w-0.5 ${rtl ? 'translate-x-1/2' : '-translate-x-1/2'}`} style={{ insetInlineStart: (playhead / 1e6) * pps }}>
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
  fps: number;
  limits: Limits;
  edgeOverride?: { edge: 'start' | 'end'; to: number; limited: boolean };
  onContext(x: number, y: number, atUs: number): void;
  tint: TrackColor;
  peaks?: Float32Array;
  hasAudio: boolean;
  ownTrackId: Id;
  allTracks: { id: Id; clips: Clip[] }[];
  onLaneHint(hint: string | null): void;
  onGuide(t: number | null): void;
  onMoveTo(start: number, target: string): void;
  onSelect(mode: 'replace' | 'toggle' | 'keep'): void;
  onTrim(edge: 'start' | 'end', at: number): void;
}) {
  const { clip, pps, selected, thumbs, label, aspect, fps, limits, edgeOverride } = props;
  const rtl = TIME_RTL;
  const drag = useRef<{ mode: Mode; startX: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ mode: Mode; dx: number; target?: string; dy?: number; alt: boolean } | null>(null);

  const begin = (mode: Mode) => (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    if (e.button !== 0) { props.onSelect('keep'); return; } // a right-click selects, it never starts a drag
    if (e.shiftKey || e.ctrlKey || e.metaKey) { props.onSelect('toggle'); return; } // add to / remove from the selection
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, startX: e.clientX, moved: false };
    props.onSelect('replace');
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) * (rtl ? -1 : 1); // towards the end of time is the same way in both directions
    if (Math.abs(dx) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.mode !== 'move') { setLive({ mode: d.mode, dx, alt: e.altKey }); props.onGuide(resolve(d.mode, dx, undefined, e.altKey).snap); return; }
    const lane = pickLane(e.clientY);
    setLive({ mode: 'move', dx, alt: e.altKey, ...lane });
    props.onGuide(resolve('move', dx, lane.target, e.altKey).snap);
    props.onLaneHint(lane.target === props.ownTrackId ? null : lane.target);
  };

  // Which lane the pointer is over: the nearest lane of the clip's own kind, or a brand new one past either end.
  const pickLane = (y: number): { target: string; dy: number } => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-lane]')];
    const own = els.find((el) => el.dataset.lane === props.ownTrackId);
    if (!own) return { target: props.ownTrackId, dy: 0 };
    const ownTop = own.getBoundingClientRect().top;
    const first = els[0]!.getBoundingClientRect();
    const last = els[els.length - 1]!.getBoundingClientRect();
    if (y < first.top - 6) return { target: 'new-top', dy: first.top - (TRACK_H + 4) - ownTop };
    if (y > last.bottom + 6) return { target: 'new-bottom', dy: last.bottom + 4 - ownTop };
    let best = own;
    let bestDist = Infinity;
    for (const el of els.filter((e) => e.dataset.kind === clip.kind)) {
      const r = el.getBoundingClientRect();
      const dist = Math.abs(y - (r.top + r.height / 2));
      if (dist < bestDist) { bestDist = dist; best = el; }
    }
    return { target: best.dataset.lane!, dy: best.getBoundingClientRect().top - ownTop };
  };
  // The one place that decides where a drag lands: caught by the magnet or snapped to a frame, then stopped at the walls.
  const frame = Math.round(1e6 / fps);
  // `limited` is true when the pointer asked for more than the wall allows (turns the frame red); `snap` is the line the magnet caught.
  const resolve = (mode: Mode, dx: number, target: string = props.ownTrackId, alt = false): { start: number; end: number; limited: boolean; snap: number | null } => {
    const dUs = Math.round((dx / pps) * 1e6);
    const clipEnd = clip.start + clip.duration;
    // The magnet looks at the points of the clip that are moving: both ends of a clip, the one edge being trimmed.
    const magnet = (want: number, offsets: number[]) => {
      const hit = alt ? null : trySnap(want, offsets, [clip.id], pps);
      return hit ? { at: hit.start, line: hit.target } : { at: want, line: null as number | null };
    };
    if (mode === 'move' && target !== props.ownTrackId) {
      // Another lane: its clips, not this lane's, are the neighbours.
      const clips = target.startsWith('new-') ? [] : props.allTracks.find((t) => t.id === target)?.clips ?? [];
      const m = magnet(snapToFrame(clip.start + dUs, fps), [0, clip.duration]);
      const start = nearestFree(clips, m.at, clip.duration);
      return { start, end: start + clip.duration, limited: start !== m.at, snap: start === m.at ? m.line : null };
    }
    if (mode === 'move') {
      const hi = Math.max(limits.prevEnd, limits.nextStart - clip.duration);
      const m = magnet(snapToFrame(clip.start + dUs, fps), [0, clip.duration]);
      const start = Math.min(Math.max(m.at, limits.prevEnd), hi);
      return { start, end: start + clip.duration, limited: m.at !== start, snap: m.at === start ? m.line : null };
    }
    if (mode === 'trimStart') {
      const m = magnet(snapToFrame(clip.start + dUs, fps), [0]);
      const start = Math.min(Math.max(m.at, limits.minTrimStart), clipEnd - frame);
      return { start, end: clipEnd, limited: m.at !== start, snap: m.at === start ? m.line : null };
    }
    const m = magnet(snapToFrame(clipEnd + dUs, fps), [0]);
    const to = Math.max(Math.min(m.at, limits.maxTrimEnd), clip.start + frame);
    return { start: clip.start, end: to, limited: m.at !== to, snap: m.at === to ? m.line : null };
  };
  const end = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    setLive(null);
    props.onGuide(null);
    if (!d?.moved) return;
    props.onLaneHint(null);
    const target = d.mode === 'move' ? pickLane(e.clientY).target : undefined;
    const r = resolve(d.mode, (e.clientX - d.startX) * (rtl ? -1 : 1), target, e.altKey);
    if (d.mode === 'move') props.onMoveTo(r.start, target!);
    else if (d.mode === 'trimStart') props.onTrim('start', r.start);
    else props.onTrim('end', r.end);
  };

  const r = live
    ? resolve(live.mode, live.dx, live.target, live.alt)
    : edgeOverride
      ? { start: edgeOverride.edge === 'start' ? edgeOverride.to : clip.start, end: edgeOverride.edge === 'end' ? edgeOverride.to : clip.start + clip.duration, limited: edgeOverride.limited, snap: null }
      : null;
  const hot = r?.limited ?? false; // at a wall: the blue frame turns red
  const left = ((r?.start ?? clip.start) / 1e6) * pps;
  const width = Math.max(MIN_CLIP_PX, (((r?.end ?? clip.start + clip.duration) - (r?.start ?? clip.start)) / 1e6) * pps);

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
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        props.onContext(e.clientX, e.clientY, clip.start + Math.round((fromStart(e.clientX, rect, rtl) / pps) * 1e6));
      }}
      className={`group absolute inset-y-0 touch-none overflow-hidden select-none ${TINT[props.tint]} ${live ? 'z-10 cursor-grabbing opacity-90' : 'cursor-grab'}`}
      style={{
        insetInlineStart: left,
        width,
        transform: live?.dy ? `translateY(${live.dy}px)` : undefined, // follows the pointer into another lane
        // Where two clips meet, the touching corners go square so they read as one run.
        borderRadius: (() => {
          const a = limits.touchPrev ? '0' : 'var(--radius-sm)'; // the start side
          const b = limits.touchNext ? '0' : 'var(--radius-sm)'; // the end side
          return rtl ? `${b} ${a} ${a} ${b}` : `${a} ${b} ${b} ${a}`; // corners are TL TR BR BL
        })(),
      }}
    >
      {list && list.length > 0 && <Strip clip={clip as Extract<Clip, { kind: 'video' }>} list={list} tileW={tileW} widthPx={width} pps={pps} />}
      {props.peaks && (clip.kind === 'audio' || clip.kind === 'video') && (
        <div aria-hidden className={`pointer-events-none absolute inset-x-0 ${clip.kind === 'audio' ? 'inset-y-1 text-white/70' : 'bottom-[5px] h-4 text-white/45'}`} style={{ transform: rtl ? 'scaleX(-1)' : undefined }}>
          <Waveform peaks={props.peaks} from={clip.sourceStart / 1e6} span={(clip.duration * clip.speed) / 1e6} widthPx={width} />
        </div>
      )}
      {(clip.kind === 'audio' || clip.kind === 'video') && props.hasAudio && (clip.muted || clip.volume === 0) && (
        <span aria-hidden className="text-fg absolute end-1.5 top-1.5 z-[6] rounded-sm bg-black/60 p-0.5"><SpeakerOffIcon size={11} /></span>
      )}
      <span aria-hidden className={`pointer-events-none absolute inset-x-0 bottom-0 h-[3px] ${BAR[props.tint]}`} />
      <span className="pointer-events-none absolute inset-x-2 top-1.5 truncate text-[10px] leading-none font-medium text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)]">{label}</span>
      {/* outline drawn inside the clip, 2px for hover and selection alike */}
      <span className={`pointer-events-none absolute inset-0 z-[5] rounded-[inherit] ${selected ? (hot ? 'shadow-[inset_0_0_0_2px_var(--color-crimson)]' : 'shadow-[inset_0_0_0_2px_var(--color-cyan)]') : 'shadow-[inset_0_0_0_1px_rgb(255_255_255/0.2)] group-hover:shadow-[inset_0_0_0_2px_rgb(255_255_255/0.3)]'}`} />
      {/* trim handles: flush with the outline, so the frame reads as one piece */}
      {(['trimStart', 'trimEnd'] as const).map((m) => (
        <span
          key={m}
          data-handle={m}
          onPointerDown={begin(m)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          className={`absolute inset-y-0 z-10 w-3 cursor-ew-resize touch-none ${selected ? (hot ? 'bg-crimson' : 'bg-cyan') : 'group-hover:bg-white/30'} ${m === 'trimStart' ? 'start-0' : 'end-0'}`}
        >
          <span className={`absolute top-1/2 left-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${selected ? 'bg-on-cyan/70' : 'group-hover:bg-white/80'}`} />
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
      {/* a soft black veil so the clip name stays readable on any footage */}
      <span className="absolute inset-0 bg-black/40" />
    </div>
  );
}

/** The cut between two touching clips: one grip moves it, so both clips change together (a rolling trim). */
function Joint(props: {
  a: Clip;
  b: Clip;
  pps: number;
  fps: number;
  onGuide(t: number | null): void;
  roomA: { before: number; after: number };
  roomB: { before: number; after: number };
  live: { to: number; limited: boolean } | null;
  onLive(v: { leftId: Id; rightId: Id; to: number; limited: boolean } | null): void;
  onCommit(a: Clip, b: Clip, to: number): void;
}) {
  const { a, b, pps, fps, roomA, roomB, live } = props;
  const rtl = TIME_RTL;
  const startX = useRef<number | null>(null);
  const frame = Math.round(1e6 / fps);
  const cut = a.start + a.duration;

  // The cut stops where either clip would run out of media, or shrink below one frame.
  const resolve = (dx: number, alt = false) => {
    const framed = snapToFrame(cut + Math.round((dx / pps) * 1e6), fps);
    const hit = alt ? null : trySnap(framed, [0], [a.id, b.id], pps);
    const want = hit ? hit.start : framed;
    const lo = Math.max(a.start + frame, cut - roomB.before);
    const hi = Math.max(lo, Math.min(b.start + b.duration - frame, cut + roomA.after));
    const to = Math.min(Math.max(want, lo), hi);
    return { to, limited: want !== to, snap: hit && to === want ? hit.target : null };
  };

  return (
    <span
      data-joint={`${a.id}:${b.id}`}
      data-tip={T.moveCut}
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); startX.current = e.clientX; }}
      onPointerMove={(e) => {
        if (startX.current === null) return;
        const { to, limited, snap } = resolve((e.clientX - startX.current) * (rtl ? -1 : 1), e.altKey);
        props.onLive({ leftId: a.id, rightId: b.id, to, limited });
        props.onGuide(snap);
      }}
      onPointerUp={(e) => {
        if (startX.current === null) return;
        const { to } = resolve((e.clientX - startX.current) * (rtl ? -1 : 1), e.altKey);
        startX.current = null;
        props.onLive(null);
        props.onGuide(null);
        if (to !== cut) props.onCommit(a, b, to);
      }}
      onPointerCancel={() => { startX.current = null; props.onLive(null); props.onGuide(null); }}
      className={`absolute top-1/2 z-30 flex h-6 w-4 ${rtl ? 'translate-x-1/2' : '-translate-x-1/2'} -translate-y-1/2 cursor-col-resize touch-none items-center justify-center gap-[3px] rounded-full shadow-[0_0_0_2px_rgb(0_0_0/0.45)] ${live?.limited ? 'bg-crimson' : 'bg-white'}`}
      style={{ insetInlineStart: ((live?.to ?? cut) / 1e6) * pps }}
    >
      <span className="h-3 w-0.5 rounded-full bg-black/60" />
      <span className="h-3 w-0.5 rounded-full bg-black/60" />
    </span>
  );
}

/** The label cell of one lane: icon and colour for what it holds, a name you can change, and a grip on the whole cell to reorder layers. */
function TrackHeader({ track, label, index, count, color, onReorder }: {
  track: { id: Id; kind: Clip['kind']; name?: string; muted?: boolean; clips: Clip[] };
  label: string;
  /** Position from the top of the list (the top layer is 0). */
  index: number;
  count: number;
  color: TrackColor;
  onReorder(v: { from: number; to: number } | null): void;
}) {
  const run = useStudio((st) => st.run);
  const openMenu = useStudio((st) => st.openMenu);
  const [editing, setEditing] = useState(false);
  const [dy, setDy] = useState<number | null>(null);
  const cancelled = useRef(false);
  const press = useRef<{ y0: number; moved: boolean; captured: boolean } | null>(null);
  const Icon = TRACK_ICON[track.kind];
  const slot = TRACK_H + 4;
  const target = (d: number) => Math.min(count - 1, Math.max(0, Math.round(index + d / slot)));
  const arrayIndex = count - 1 - index; // the engine lists layers bottom to top

  const commit = (value: string) => {
    if (!cancelled.current && value.trim() !== (track.name ?? '')) run({ type: 'renameTrack', trackId: track.id, name: value });
    setEditing(false);
  };
  const colors: { id: TrackColor; label: string }[] = [{ id: 'cyan', label: T.colorBlue }, { id: 'amber', label: T.colorYellow }, { id: 'crimson', label: T.colorRed }];

  return (
    <div
      className={`bg-white/[0.04] flex touch-none items-center gap-2 rounded-sm px-2 ${dy !== null ? 'relative z-20 opacity-80' : ''}`}
      style={{ height: TRACK_H, transform: dy !== null ? `translateY(${dy}px)` : undefined }}
      onPointerDown={(e) => {
        if (editing || e.button !== 0 || (e.target as HTMLElement).closest('input, [data-nodrag]')) return;
        press.current = { y0: e.clientY, moved: false, captured: false };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p) return;
        const d = e.clientY - p.y0;
        if (!p.moved && Math.abs(d) < 5) return;
        if (!p.captured) { e.currentTarget.setPointerCapture(e.pointerId); p.captured = true; } // only once it is a drag, so double-click still renames
        p.moved = true;
        setDy(d);
        onReorder({ from: index, to: target(d) });
      }}
      onPointerUp={(e) => {
        const p = press.current;
        press.current = null;
        if (!p?.moved) return;
        const to = target(e.clientY - p.y0);
        setDy(null);
        onReorder(null);
        if (to !== index) run({ type: 'moveTrack', trackId: track.id, index: count - 1 - to });
      }}
      onPointerCancel={() => { press.current = null; setDy(null); onReorder(null); }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e.clientX, e.clientY, [
          { label: T.renameTrack, onSelect: () => { cancelled.current = false; setEditing(true); } },
          'separator',
          ...colors.map((c) => ({ label: c.label, swatch: COLOR_VAR[c.id], checked: color === c.id, onSelect: () => run({ type: 'setTrackColor', trackId: track.id, color: c.id }) })),
          'separator',
          { label: T.layerForward, disabled: index === 0, onSelect: () => run({ type: 'moveTrack', trackId: track.id, index: arrayIndex + 1 }) },
          { label: T.layerBackward, disabled: index === count - 1, onSelect: () => run({ type: 'moveTrack', trackId: track.id, index: arrayIndex - 1 }) },
          'separator',
          { label: T.deleteTrack, danger: true, disabled: track.clips.length > 0, onSelect: () => run({ type: 'removeTrack', trackId: track.id }) },
        ]);
      }}
    >
      <span className={`${INK[color]} shrink-0 cursor-grab`}><Icon size={14} /></span>
      {editing ? (
        <input
          autoFocus
          dir="auto"
          maxLength={40}
          defaultValue={track.name ?? ''}
          placeholder={label}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
            e.stopPropagation();
          }}
          className="bg-canvas text-fg min-w-0 flex-1 rounded-sm px-1.5 py-1 text-xs outline-none focus:shadow-[0_0_0_2px_var(--color-cyan)]"
        />
      ) : (
        <button type="button" dir="auto" data-tip={label} onDoubleClick={() => { cancelled.current = false; setEditing(true); }} className="text-fg-muted min-w-0 flex-1 cursor-grab truncate text-start text-xs">
          {label}
        </button>
      )}
      {(track.kind === 'video' || track.kind === 'audio') && !editing && (
        <button
          type="button"
          data-nodrag
          aria-pressed={!!track.muted}
          aria-label={track.muted ? T.unmuteTrack : T.muteTrack}
          data-tip={track.muted ? T.unmuteTrack : T.muteTrack}
          onClick={() => run({ type: 'setTrackMuted', trackId: track.id, muted: !track.muted })}
          className={`inline-flex size-5 shrink-0 items-center justify-center rounded-sm ${track.muted ? 'text-crimson' : 'text-fg-subtle hover:text-fg'}`}
        >
          {track.muted ? <SpeakerOffIcon size={13} /> : <SpeakerIcon size={13} />}
        </button>
      )}
    </div>
  );
}

/** The sound of a clip as a row of vertical bars, one every couple of pixels, drawn from the stored loudness. */
function Waveform({ peaks, from, span, widthPx }: { peaks: Float32Array; from: number; span: number; widthPx: number }) {
  const d = useMemo(() => {
    const n = Math.max(2, Math.min(1500, Math.round(widthPx / 2)));
    let out = '';
    for (let i = 0; i < n; i++) {
      const a = Math.floor((from + (i / n) * span) * PEAKS_PER_SECOND);
      const b = Math.max(a + 1, Math.ceil((from + ((i + 1) / n) * span) * PEAKS_PER_SECOND));
      let peak = 0;
      for (let k = Math.max(0, a); k < Math.min(peaks.length, b); k++) if (peaks[k]! > peak) peak = peaks[k]!;
      const h = Math.max(0.8, Math.min(1, peak * 1.6) * 48); // a little gain so quiet speech is still visible
      out += `M${i + 0.5} ${50 - h}V${50 + h}`;
    }
    return { d: out, n };
  }, [peaks, from, span, widthPx]);
  return (
    <svg viewBox={`0 0 ${d.n} 100`} preserveAspectRatio="none" className="size-full">
      <path d={d.d} stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" fill="none" />
    </svg>
  );
}
