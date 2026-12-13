'use client';

import { findClip, type ChromaKey, type Clip, type EffectName, type Id } from '@reffect/engine';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatTime } from '../_lib/render';
import { T } from '../_lib/strings';
import { selectProject, useStudio, type ClipPatch } from '../_state/studio';
import { FilmIcon, SparklesIcon, TextIcon, UploadIcon } from './Icons';
import { sectionLabel } from './ui';

const EFFECTS: EffectName[] = ['zoom-in', 'rgb-split', 'shake', 'flash', 'fade'];
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

// ---------------------------------------------------------------- fields

/** A number you can type, step with the arrow keys, or (when it has a range) drag; edits apply on Enter, blur or release. */
function NumberField(props: { label: string; value: number; min: number; max: number; step?: number; unit?: string; digits?: number; slider?: boolean; onCommit(v: number): void }) {
  const { label, value, min, max, step = 1, unit = '', digits = 0, slider = false, onCommit } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const cancelled = useRef(false);

  const commitText = () => {
    const n = parseFloat((draft ?? '').replace(',', '.'));
    if (!cancelled.current && Number.isFinite(n)) onCommit(clamp(n, min, shown_max()));
    setDraft(null);
  };
  const shown_max = () => max;
  const shown = drag ?? value;

  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <label className="flex items-center justify-between gap-3">
        <span className="text-fg-muted">{label}</span>
        <span dir="ltr" className="bg-canvas flex h-8 w-24 items-center gap-1 rounded-md px-2 transition-shadow duration-200 ease-standard focus-within:shadow-[0_0_0_2px_var(--color-cyan)]">
          <input
            inputMode="decimal"
            value={draft ?? String(round(shown, digits))}
            onFocus={(e) => { cancelled.current = false; e.currentTarget.select(); }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitText}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
              else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                onCommit(clamp(round(value + (e.key === 'ArrowUp' ? step : -step), digits), min, max));
              }
              e.stopPropagation();
            }}
            className="text-fg w-full min-w-0 bg-transparent text-end tabular-nums outline-none"
          />
          {unit && <span className="text-fg-subtle">{unit}</span>}
        </span>
      </label>
      {slider && (
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={shown}
          aria-label={label}
          onChange={(e) => setDrag(parseFloat(e.target.value))}
          onPointerUp={() => { if (drag !== null) { onCommit(drag); setDrag(null); } }}
          onKeyUp={() => { if (drag !== null) { onCommit(drag); setDrag(null); } }}
          onBlur={() => setDrag(null)}
          className="w-full accent-[var(--color-cyan)]"
        />
      )}
    </div>
  );
}

function TextAreaField({ label, value, onCommit }: { label: string; value: string; onCommit(v: string): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex flex-col gap-1.5 text-xs">
      <span className="text-fg-muted">{label}</span>
      <textarea
        rows={3}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== null && draft !== value && draft.trim()) onCommit(draft); setDraft(null); }}
        onKeyDown={(e) => e.stopPropagation()}
        className="bg-canvas text-fg w-full resize-none rounded-md px-2 py-2 text-sm outline-none transition-shadow duration-200 ease-standard focus:shadow-[0_0_0_2px_var(--color-cyan)]"
      />
    </label>
  );
}

function ColorField({ label, value, onCommit }: { label: string; value: string; onCommit(v: string): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const el = useRef<HTMLInputElement>(null);
  // The native "change" fires once the picker closes, so a colour is one undo step, not hundreds.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const done = () => { onCommit(node.value.toUpperCase()); setDraft(null); };
    node.addEventListener('change', done);
    return () => node.removeEventListener('change', done);
  });
  return (
    <label className="flex items-center justify-between gap-3 text-xs">
      <span className="text-fg-muted">{label}</span>
      <input ref={el} type="color" value={(draft ?? value).slice(0, 7)} onChange={(e) => setDraft(e.target.value)} className="bg-canvas h-8 w-24 rounded-md p-1" />
    </label>
  );
}

const DEFAULT_KEY: ChromaKey = { color: '#00FF00', similarity: 0.4, smoothness: 0.1 };

/** Background removal for a green or blue screen: a switch, the colour to remove, and how forgiving to be. */
function ChromaFields({ chroma, onChange }: { chroma: ChromaKey | null | undefined; onChange(v: ChromaKey | null): void }) {
  const on = !!chroma;
  const key = chroma ?? DEFAULT_KEY;
  const canPick = typeof window !== 'undefined' && 'EyeDropper' in window;
  const pick = async () => {
    try {
      const EyeDropper = (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
      const { sRGBHex } = await new EyeDropper().open();
      onChange({ ...key, color: sRGBHex.toUpperCase() });
    } catch { /* cancelled with Esc */ }
  };
  return (
    <div className="border-line flex flex-col gap-3 border-t pt-3">
      <label className="flex items-center justify-between gap-3 text-xs font-medium">
        {T.chromaTitle}
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? DEFAULT_KEY : null)} className="size-4 accent-[var(--color-cyan)]" />
      </label>
      {on && (
        <>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><ColorField label={T.fieldKeyColor} value={key.color} onCommit={(v) => onChange({ ...key, color: v })} /></div>
            {canPick && <button type="button" data-tip={T.pickColor} aria-label={T.pickColor} onClick={pick} className="bg-canvas text-fg-muted hover:text-fg h-8 shrink-0 rounded-md px-2 text-[11px] outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">{T.pickColor}</button>}
          </div>
          <NumberField label={T.fieldSimilarity} value={key.similarity * 100} min={0} max={100} unit="%" slider onCommit={(v) => onChange({ ...key, similarity: v / 100 })} />
          <NumberField label={T.fieldSmoothness} value={key.smoothness * 100} min={0} max={100} unit="%" slider onCommit={(v) => onChange({ ...key, smoothness: v / 100 })} />
        </>
      )}
    </div>
  );
}

function ReadOut({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-fg-muted">{label}</span>
      <bdi className="text-fg truncate tabular-nums">{value}</bdi>
    </div>
  );
}

// ---------------------------------------------------------------- nodes

function Node({ title, icon, accent, children, portIn = true, portOut = true }: { title: string; icon: ReactNode; accent: string; children?: ReactNode; portIn?: boolean; portOut?: boolean }) {
  const port = 'bg-panel border-line-strong absolute left-1/2 size-2 -translate-x-1/2 rounded-full border';
  return (
    <div className="bg-panel relative flex flex-col gap-3 rounded-md p-3">
      {portIn && <span aria-hidden className={`${port} top-0 -translate-y-1/2`} />}
      {portOut && <span aria-hidden className={`${port} bottom-0 translate-y-1/2`} />}
      <div className="flex items-center gap-2 text-xs font-medium">
        <span className={`inline-flex size-6 items-center justify-center rounded-sm ${accent}`}>{icon}</span>
        {title}
      </div>
      {children}
    </div>
  );
}

/** The wire between two nodes. */
const Wire = () => <span aria-hidden className="mx-auto block h-4 w-px bg-white/20" />;

const iconFor = (c: Clip) => (c.kind === 'text' ? <TextIcon size={14} /> : c.kind === 'effect' ? <SparklesIcon size={14} /> : <FilmIcon size={14} />);
const accentFor = (c: Clip) => (c.kind === 'text' ? 'bg-track-text text-on-amber' : c.kind === 'effect' ? 'bg-track-effect text-on-crimson' : 'bg-track-video text-on-cyan');

export function NodesPanel() {
  const project = useStudio(selectProject);
  const selection = useStudio((s) => s.selection);
  const select = useStudio((s) => s.select);
  const update = useStudio((s) => s.updateClip);
  const edit = (id: Id) => (patch: ClipPatch) => update(id, patch);

  const header = (
    <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
      <h2 className={sectionLabel}>{T.navNodes}</h2>
    </div>
  );
  const note = (text: string) => <div className="text-fg-subtle flex flex-1 items-center justify-center px-6 pb-8 text-center text-xs">{text}</div>;

  if (selection.length !== 1) return <div className="flex min-h-0 flex-1 flex-col">{header}{note(selection.length === 0 ? T.nodesPick : T.nodesOne)}</div>;
  const loc = findClip(project, selection[0]!);
  if (!loc) return <div className="flex min-h-0 flex-1 flex-col">{header}{note(T.nodesPick)}</div>;

  const clip = loc.clip;
  const patch = edit(clip.id);
  const media = 'mediaId' in clip ? project.media[clip.mediaId] : undefined;
  const { width, height, fps } = project.settings;

  // Everything else that is on screen at the same time as this clip.
  const linked = project.tracks
    .flatMap((t) => t.clips)
    .filter((c) => c.id !== clip.id && c.kind !== 'audio' && c.start < clip.start + clip.duration && clip.start < c.start + c.duration);

  const labelOf = (c: Clip) => (c.kind === 'text' ? c.text : c.kind === 'effect' ? c.effect : project.media[c.mediaId]?.name ?? '');

  const transformFields = (t: { x: number; y: number; scale: number; rotation: number; opacity: number }) => (
    <>
      <NumberField label={T.fieldScale} value={t.scale * 100} min={10} max={400} unit="%" slider onCommit={(v) => patch({ transform: { scale: v / 100 } })} />
      <NumberField label={T.fieldX} value={t.x * 100} min={-100} max={100} unit="%" slider onCommit={(v) => patch({ transform: { x: v / 100 } })} />
      <NumberField label={T.fieldY} value={t.y * 100} min={-100} max={100} unit="%" slider onCommit={(v) => patch({ transform: { y: v / 100 } })} />
      <NumberField label={T.fieldRotation} value={t.rotation} min={-180} max={180} unit="°" slider onCommit={(v) => patch({ transform: { rotation: v } })} />
      <NumberField label={T.fieldOpacity} value={t.opacity * 100} min={0} max={100} unit="%" slider onCommit={(v) => patch({ transform: { opacity: v / 100 } })} />
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {media && clip.kind !== 'text' && clip.kind !== 'effect' && (
          <>
            <Node title={T.nodeSource} icon={<UploadIcon size={14} />} accent="bg-raised text-fg" portIn={false}>
              <ReadOut label={media.name} value={formatTime(media.durationUs ?? 0)} />
              {media.width && media.height && <ReadOut label={T.fieldSize} value={`${media.width}×${media.height}`} />}
            </Node>
            <Wire />
          </>
        )}

        <Node
          title={clip.kind === 'text' ? T.nodeText : clip.kind === 'effect' ? T.nodeEffect : T.nodeClip}
          icon={iconFor(clip)}
          accent={accentFor(clip)}
          portIn={!!media && clip.kind !== 'text' && clip.kind !== 'effect'}
        >
          <ReadOut label={T.fieldDuration} value={formatTime(clip.duration)} />
          {clip.kind === 'video' && (
            <>
              {transformFields(clip.transform)}
              <NumberField label={T.fieldSpeed} value={clip.speed} min={0.25} max={4} step={0.25} digits={2} unit="×" slider onCommit={(v) => patch({ speed: v })} />
              <NumberField label={T.fieldVolume} value={clip.volume * 100} min={0} max={200} unit="%" slider onCommit={(v) => patch({ volume: v / 100 })} />
              <ChromaFields chroma={clip.chroma} onChange={(v) => patch({ chroma: v })} />
            </>
          )}
          {clip.kind === 'audio' && (
            <>
              <NumberField label={T.fieldSpeed} value={clip.speed} min={0.25} max={4} step={0.25} digits={2} unit="×" slider onCommit={(v) => patch({ speed: v })} />
              <NumberField label={T.fieldVolume} value={clip.volume * 100} min={0} max={200} unit="%" slider onCommit={(v) => patch({ volume: v / 100 })} />
            </>
          )}
          {clip.kind === 'text' && (
            <>
              <TextAreaField label={T.fieldContent} value={clip.text} onCommit={(v) => patch({ text: v })} />
              <NumberField label={T.fieldTextSize} value={clip.style.size * 100} min={2} max={30} digits={1} unit="%" slider onCommit={(v) => patch({ style: { size: v / 100 } })} />
              <ColorField label={T.fieldColor} value={clip.style.color} onCommit={(v) => patch({ style: { color: v } })} />
              {transformFields(clip.transform)}
            </>
          )}
          {clip.kind === 'effect' && (
            <>
              <label className="flex items-center justify-between gap-3 text-xs">
                <span className="text-fg-muted">{T.fieldEffect}</span>
                <select value={clip.effect} onChange={(e) => patch({ effect: e.target.value as EffectName })} className="bg-canvas text-fg h-8 w-32 rounded-md px-2 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
                  {EFFECTS.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <NumberField label={T.fieldIntensity} value={clip.intensity * 100} min={0} max={200} unit="%" slider onCommit={(v) => patch({ intensity: v / 100 })} />
            </>
          )}
        </Node>

        {linked.map((c) => (
          <div key={c.id}>
            <Wire />
            <button
              type="button"
              onClick={() => select(c.id)}
              data-tip={T.nodeLinked}
              className="bg-panel hover:bg-raised relative flex w-full items-center gap-2 rounded-md p-3 text-start text-xs outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
            >
              <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-sm ${accentFor(c)}`}>{iconFor(c)}</span>
              <span className="min-w-0 flex-1 truncate">{labelOf(c)}</span>
              <bdi className="text-fg-subtle tabular-nums">{formatTime(c.start)}</bdi>
            </button>
          </div>
        ))}

        <Wire />
        <Node title={T.nodeOutput} icon={<UploadIcon size={14} className="rotate-180" />} accent="bg-raised text-fg" portOut={false}>
          <ReadOut label={T.fieldSize} value={`${width}×${height}`} />
          <ReadOut label="fps" value={String(fps)} />
        </Node>
      </div>
    </div>
  );
}
