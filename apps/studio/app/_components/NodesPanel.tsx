'use client';

import { containScale, findClip, localize, type Clip, type EffectInstance, type Id, type ParamDef, type ParamValue } from '@reffect/engine';
import { useRef, useState, type ReactNode } from 'react';
import { useEffects } from '../_lib/effects';
import { DEFAULT_FONT, FONTS } from '../_lib/fonts';
import { formatTime } from '../_lib/render';
import { T, useLocale } from '../_lib/strings';
import { selectProject, useStudio, type ClipPatch } from '../_state/studio';
import { ColorField } from './ColorPicker';
import { AlignCenterIcon, AlignEndIcon, AlignStartIcon, ChevronDownIcon, ChevronUpIcon, FilmIcon, SparklesIcon, SpeakerIcon, TextIcon, TrashIcon, UploadIcon } from './Icons';
import { Switch } from './Switch';
import { iconBtn, pillSecondary, sectionLabel } from './ui';

const EFFECTS = ['zoom-in', 'rgb-split', 'shake', 'flash', 'fade'] as const;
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
          style={{ '--p': `${((shown - min) / (max - min)) * 100}%` } as React.CSSProperties}
          className="w-full"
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

function SelectField({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange(v: string): void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-xs">
      <span className="text-fg-muted">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="bg-canvas text-fg h-8 w-32 rounded-md px-2 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** A heading with a switch; what it controls is shown only while it is on. */
function Toggle({ label, on, onChange, children }: { label: string; on: boolean; onChange(v: boolean): void; children?: ReactNode }) {
  return (
    <div className="border-line flex flex-col gap-3 border-t pt-3">
      <div className="flex items-center justify-between gap-3 text-xs font-medium">
        {label}
        <Switch checked={on} onChange={onChange} label={label} />
      </div>
      {on && children}
    </div>
  );
}

const SHADOW = { color: '#000000', opacity: 0.6, blur: 0.008, x: 0.003, y: 0.003 };
const STROKE = { color: '#000000', width: 0.004 };
const UNIT_LABEL: Record<string, string> = { px: 'px', '%': '%', deg: '°', x: '×' };

/** One setting of an effect, drawn from its definition. */
function ParamField({ def, value, onChange }: { def: ParamDef; value: ParamValue | undefined; onChange(v: ParamValue): void }) {
  const locale = useLocale();
  const label = localize(def.label, locale);
  switch (def.type) {
    case 'number': {
      const step = def.step ?? 1;
      return <NumberField label={label} value={typeof value === 'number' ? value : def.default} min={def.min} max={def.max} step={step} digits={step < 1 ? 2 : 0} unit={def.unit ? UNIT_LABEL[def.unit] : undefined} slider onCommit={onChange} />;
    }
    case 'color':
      return <ColorField label={label} value={typeof value === 'string' ? value : def.default} onCommit={onChange} />;
    case 'boolean':
      return (
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-fg-muted">{label}</span>
          <Switch checked={typeof value === 'boolean' ? value : def.default} onChange={onChange} label={label} />
        </div>
      );
    case 'select':
      return <SelectField label={label} value={typeof value === 'string' ? value : def.default} options={def.options.map((o) => ({ value: o.value, label: localize(o.label, locale) }))} onChange={onChange} />;
  }
}

/** The effects on a clip, in the order they run: a switch, the settings from the definition, and move / remove. */
function EffectsSection({ clipId, list }: { clipId: Id; list: EffectInstance[] }) {
  const registry = useEffects();
  const locale = useLocale();
  const run = useStudio((s) => s.run);
  const update = (e: EffectInstance, patch: { enabled?: boolean; params?: Record<string, ParamValue> }) => run({ type: 'updateEffect', clipId, effectId: e.id, patch });

  return (
    <div className="border-line flex flex-col gap-3 border-t pt-3">
      <div className="text-xs font-medium">{T.nodeEffects}</div>
      {list.length === 0 && <p className="text-fg-subtle text-xs">{T.effectsNone}</p>}
      {list.map((e, i) => {
        const def = registry.get(e.effect);
        const name = def ? localize(def.name, locale) : e.effect;
        return (
          <div key={e.id} className="bg-canvas flex flex-col gap-3 rounded-md p-2.5">
            <div className="flex items-center gap-1 text-xs font-medium">
              <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
              {i > 0 && <button type="button" aria-label={T.effectMoveUp} data-tip={T.effectMoveUp} onClick={() => run({ type: 'moveEffect', clipId, effectId: e.id, index: i - 1 })} className={iconBtn}><ChevronUpIcon size={14} /></button>}
              {i < list.length - 1 && <button type="button" aria-label={T.effectMoveDown} data-tip={T.effectMoveDown} onClick={() => run({ type: 'moveEffect', clipId, effectId: e.id, index: i + 1 })} className={iconBtn}><ChevronDownIcon size={14} /></button>}
              <button type="button" aria-label={T.effectRemove} data-tip={T.effectRemove} onClick={() => run({ type: 'removeEffect', clipId, effectId: e.id })} className={iconBtn}><TrashIcon size={14} /></button>
              <Switch checked={e.enabled} onChange={(v) => update(e, { enabled: v })} label={name} />
            </div>
            {!def && <p className="text-fg-subtle text-xs">{T.effectMissing}</p>}
            {def && e.enabled && def.params.map((p) => <ParamField key={p.id} def={p} value={e.params[p.id]} onChange={(v) => update(e, { params: { [p.id]: v } })} />)}
          </div>
        );
      })}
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
  const extract = useStudio((s) => s.extractAudio);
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

  // Sizes are shown in pixels of the project's canvas; the project stores fractions so it survives a change of canvas size.
  // A video's scale is relative to its own pixels (1 = actual size), so the size shown is its real size in canvas pixels
  // and does not change when the canvas does. Fit and Fill pick the scale that matches the canvas right now.
  const mw = media?.width ?? 0;
  const mh = media?.height ?? 0;
  const natW = mw || width;
  const natH = mh || height;
  const fitScale = mw && mh ? containScale(width, height, mw, mh) : 1;
  const fillScale = mw && mh ? Math.max(width / mw, height / mh) : 1;

  const transformFields = (t: { x: number; y: number; scale: number; rotation: number; opacity: number }, withSize: boolean) => (
    <>
      {withSize && (
        <>
          <NumberField label={T.fieldWidth} value={t.scale * natW} min={natW * 0.05} max={natW * 4} unit="px" slider onCommit={(v) => patch({ transform: { scale: v / natW } })} />
          <ReadOut label={T.fieldHeight} value={`${Math.round(t.scale * natH)} px`} />
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-fg-muted">{T.fieldCanvasSize}</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => patch({ transform: { scale: fitScale } })} className={`${pillSecondary} h-8 px-3 text-xs`}>{T.fitCanvas}</button>
              <button type="button" onClick={() => patch({ transform: { scale: fillScale } })} className={`${pillSecondary} h-8 px-3 text-xs`}>{T.fillCanvas}</button>
            </div>
          </div>
        </>
      )}
      <NumberField label={T.fieldX} value={t.x * width} min={-width} max={width} unit="px" slider onCommit={(v) => patch({ transform: { x: v / width } })} />
      <NumberField label={T.fieldY} value={t.y * height} min={-height} max={height} unit="px" slider onCommit={(v) => patch({ transform: { y: v / height } })} />
      <NumberField label={T.fieldRotation} value={t.rotation} min={-180} max={180} unit="°" slider onCommit={(v) => patch({ transform: { rotation: v } })} />
      <NumberField label={T.fieldOpacity} value={t.opacity * 100} min={0} max={100} unit="%" slider onCommit={(v) => patch({ transform: { opacity: v / 100 } })} />
    </>
  );

  /** Sound controls for a clip that can have sound: mute, volume, fades, and pulling the sound out onto its own track. */
  const audioFields = (c: Extract<Clip, { kind: 'video' | 'audio' }>) => {
    if (!media?.hasAudio) return c.kind === 'video' ? <div className="border-line text-fg-subtle border-t pt-3 text-xs">{T.noAudioInClip}</div> : null;
    const maxFade = (other: number | undefined) => Math.max(0, (c.duration - (other ?? 0)) / 1e6);
    return (
      <div className="border-line flex flex-col gap-3 border-t pt-3">
        <div className="text-xs font-medium">{T.audioTitle}</div>
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-fg-muted">{T.fieldMuted}</span>
          <Switch checked={!!c.muted} onChange={(v) => patch({ muted: v })} label={T.fieldMuted} />
        </div>
        <NumberField label={T.fieldVolume} value={c.volume * 100} min={0} max={200} unit="%" slider onCommit={(v) => patch({ volume: v / 100 })} />
        <NumberField label={T.fieldFadeIn} value={(c.fadeIn ?? 0) / 1e6} min={0} max={maxFade(c.fadeOut)} step={0.1} digits={1} unit="s" slider onCommit={(v) => patch({ fadeIn: Math.round(v * 1e6) })} />
        <NumberField label={T.fieldFadeOut} value={(c.fadeOut ?? 0) / 1e6} min={0} max={maxFade(c.fadeIn)} step={0.1} digits={1} unit="s" slider onCommit={(v) => patch({ fadeOut: Math.round(v * 1e6) })} />
        {c.kind === 'video' && (
          <button type="button" onClick={() => extract(c.id)} className="border-line-strong text-fg-muted hover:text-fg hover:bg-raised flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-dashed text-xs outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
            <SpeakerIcon size={15} />
            {T.extractAudio}
          </button>
        )}
      </div>
    );
  };

  const textFields = (c: Extract<Clip, { kind: 'text' }>) => {
    const st = c.style;
    const setStyle = (style: NonNullable<ClipPatch['style']>) => patch({ style });
    const fonts = FONTS.some((f) => f.stack === st.fontFamily) ? FONTS : [...FONTS, { label: st.fontFamily.split(',')[0]!.replace(/"/g, ''), stack: st.fontFamily }];
    const weights = [400, 500, 700, 900];
    const weightLabel = (w: number) => (w === 400 ? T.weightRegular : w === 500 ? T.weightMedium : w === 700 ? T.weightBold : w === 900 ? T.weightBlack : String(w));
    const shadow = st.shadow ?? SHADOW;
    const stroke = st.stroke ?? STROKE;
    const aligns = [{ id: 'start', Icon: AlignStartIcon, label: T.alignStart }, { id: 'center', Icon: AlignCenterIcon, label: T.alignCenter }, { id: 'end', Icon: AlignEndIcon, label: T.alignEnd }] as const;
    return (
      <>
        <TextAreaField label={T.fieldContent} value={c.text} onCommit={(v) => patch({ text: v })} />
        <SelectField label={T.fieldFont} value={st.fontFamily || DEFAULT_FONT} options={fonts.map((f) => ({ value: f.stack, label: f.label }))} onChange={(v) => setStyle({ fontFamily: v })} />
        <SelectField label={T.fieldWeight} value={String(st.weight)} options={(weights.includes(st.weight) ? weights : [...weights, st.weight]).map((w) => ({ value: String(w), label: weightLabel(w) }))} onChange={(v) => setStyle({ weight: Number(v) })} />
        <NumberField label={T.fieldTextSize} value={st.size * height} min={8} max={height * 0.4} unit="px" slider onCommit={(v) => setStyle({ size: v / height })} />
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-fg-muted">{T.fieldAlign}</span>
          <div dir="ltr" className="bg-canvas flex gap-0.5 rounded-md p-0.5">
            {aligns.map(({ id, Icon, label }) => (
              <button key={id} type="button" aria-label={label} aria-pressed={st.align === id} data-tip={label} onClick={() => setStyle({ align: id })} className={`inline-flex h-7 w-8 items-center justify-center rounded-[6px] outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${st.align === id ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg'}`}>
                <Icon size={15} />
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-fg-muted">{T.fieldItalic}</span>
          <Switch checked={!!st.italic} onChange={(v) => setStyle({ italic: v })} label={T.fieldItalic} />
        </div>
        <ColorField label={T.fieldColor} value={st.color} onCommit={(v) => setStyle({ color: v })} />
        <Toggle label={T.fieldBackground} on={!!st.background} onChange={(v) => setStyle({ background: v ? '#000000' : null })}>
          <ColorField label={T.fieldColor} value={st.background ?? '#000000'} onCommit={(v) => setStyle({ background: v })} />
        </Toggle>
        <Toggle label={T.fieldOutline} on={!!st.stroke} onChange={(v) => setStyle({ stroke: v ? STROKE : null })}>
          <ColorField label={T.fieldColor} value={stroke.color} onCommit={(v) => setStyle({ stroke: { ...stroke, color: v } })} />
          <NumberField label={T.fieldThickness} value={stroke.width * height} min={0} max={height * 0.03} digits={1} unit="px" slider onCommit={(v) => setStyle({ stroke: { ...stroke, width: v / height } })} />
        </Toggle>
        <Toggle label={T.fieldShadow} on={!!st.shadow} onChange={(v) => setStyle({ shadow: v ? SHADOW : null })}>
          <ColorField label={T.fieldColor} value={shadow.color} onCommit={(v) => setStyle({ shadow: { ...shadow, color: v } })} />
          <NumberField label={T.fieldOpacity} value={shadow.opacity * 100} min={0} max={100} unit="%" slider onCommit={(v) => setStyle({ shadow: { ...shadow, opacity: v / 100 } })} />
          <NumberField label={T.fieldBlur} value={shadow.blur * height} min={0} max={height * 0.05} digits={1} unit="px" slider onCommit={(v) => setStyle({ shadow: { ...shadow, blur: v / height } })} />
          <NumberField label={T.fieldOffsetX} value={shadow.x * height} min={-height * 0.03} max={height * 0.03} digits={1} unit="px" slider onCommit={(v) => setStyle({ shadow: { ...shadow, x: v / height } })} />
          <NumberField label={T.fieldOffsetY} value={shadow.y * height} min={-height * 0.03} max={height * 0.03} digits={1} unit="px" slider onCommit={(v) => setStyle({ shadow: { ...shadow, y: v / height } })} />
        </Toggle>
      </>
    );
  };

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
              {transformFields(clip.transform, true)}
              <NumberField label={T.fieldSpeed} value={clip.speed} min={0.25} max={4} step={0.25} digits={2} unit="×" slider onCommit={(v) => patch({ speed: v })} />
              {audioFields(clip)}
              <EffectsSection clipId={clip.id} list={clip.effects ?? []} />
            </>
          )}
          {clip.kind === 'audio' && (
            <>
              <NumberField label={T.fieldSpeed} value={clip.speed} min={0.25} max={4} step={0.25} digits={2} unit="×" slider onCommit={(v) => patch({ speed: v })} />
              {audioFields(clip)}
            </>
          )}
          {clip.kind === 'text' && (
            <>
              {textFields(clip)}
              {transformFields(clip.transform, false)}
              <EffectsSection clipId={clip.id} list={clip.effects ?? []} />
            </>
          )}
          {clip.kind === 'effect' && (
            <>
              <label className="flex items-center justify-between gap-3 text-xs">
                <span className="text-fg-muted">{T.fieldEffect}</span>
                <select value={clip.effect} onChange={(e) => patch({ effect: e.target.value as (typeof EFFECTS)[number] })} className="bg-canvas text-fg h-8 w-32 rounded-md px-2 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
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
