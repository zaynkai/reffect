import { effectTargets, filterString, resolveParams, type EffectInstance, type FramePlan, type Id } from '@reffect/engine';
import { drawUpright, type PictureFrame, type VideoSource } from '@reffect/engine/host';
import { displaySize } from '@reffect/engine/media';
import { effects } from './effects';

/** Two scratch canvases, reused: a picture is built here (keyed, filtered), then drawn through the clip's transform. */
const scratch: (HTMLCanvasElement | null)[] = [null, null];
function scratchCanvas(i: 0 | 1, width: number, height: number): HTMLCanvasElement {
  const c = (scratch[i] ??= document.createElement('canvas'));
  if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
  return c;
}

interface Key { color: string; similarity: number; smoothness: number }

/** What an effect list comes down to when drawing: runs of CSS filters, and pixel passes between them. */
type Stage = { kind: 'filter'; css: string } | { kind: 'key'; key: Key };

const canvasFilter = (): boolean => typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/**
 * Turns a clip's effects into drawing stages, in order. Effects whose definition is missing, that do not fit this kind
 * of clip, or that change nothing are left out; neighbouring filters merge into one.
 */
function stagesOf(list: EffectInstance[], target: 'video' | 'text', frameHeight: number): Stage[] {
  const out: Stage[] = [];
  const filters = canvasFilter();
  for (const inst of list) {
    const def = effects.get(inst.effect);
    if (!def || !effectTargets(def).includes(target)) continue;
    const params = resolveParams(def, inst.params);
    if (def.render.type === 'filter') {
      const css = filters ? filterString(def, params, frameHeight) : '';
      if (!css) continue;
      const last = out[out.length - 1];
      if (last?.kind === 'filter') last.css += ` ${css}`;
      else out.push({ kind: 'filter', css });
    } else if (def.render.name === 'chroma-key') {
      out.push({ kind: 'key', key: { color: params.color as string, similarity: (params.similarity as number) / 100, smoothness: (params.smoothness as number) / 100 } });
    }
  }
  return out;
}

/** Turns pixels near the key colour transparent, with a soft edge, and pulls the key colour's spill out of what stays. */
function keyOut(canvas: HTMLCanvasElement, key: Key): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const kr = parseInt(key.color.slice(1, 3), 16);
  const kg = parseInt(key.color.slice(3, 5), 16);
  const kb = parseInt(key.color.slice(5, 7), 16);
  // Compare colour (Cb/Cr), not brightness, so a shadowed part of the screen is still removed.
  const cbOf = (r: number, g: number, b: number) => -0.168736 * r - 0.331264 * g + 0.5 * b;
  const crOf = (r: number, g: number, b: number) => 0.5 * r - 0.418688 * g - 0.081312 * b;
  const kcb = cbOf(kr, kg, kb);
  const kcr = crOf(kr, kg, kb);
  const lo = key.similarity * 0.8;
  const span = key.smoothness * 0.4 + 0.001;
  const dominant = kg >= kr && kg >= kb ? 1 : kb >= kr && kb >= kg ? 2 : 0; // which channel spills
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    const dist = Math.hypot(cbOf(r, g, b) - kcb, crOf(r, g, b) - kcr) / 181;
    const t = Math.min(1, Math.max(0, (dist - lo) / span));
    const a = t * t * (3 - 2 * t); // smoothstep
    d[i + 3] = Math.round(d[i + 3]! * a);
    if (a > 0 && a < 1) {
      const others = dominant === 0 ? Math.max(g, b) : dominant === 1 ? Math.max(r, b) : Math.max(r, g);
      if (d[i + dominant]! > others) d[i + dominant] = others; // no green halo on the edge
    }
  }
  ctx.putImageData(img, 0, 0);
}

const rgba = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;

type TextStyleLike = { fontFamily: string; size: number; weight: number; italic?: boolean };
export const fontOf = (s: TextStyleLike, frameH: number) => `${s.italic ? 'italic ' : ''}${s.weight} ${s.size * frameH}px ${s.fontFamily}`;

let measurer: CanvasRenderingContext2D | null = null;
/** How big a block of text is on a canvas `frameH` pixels tall: the box a selection outline should wrap. */
export function textBox(text: string, style: TextStyleLike, frameH: number): { w: number; h: number } {
  measurer ??= document.createElement('canvas').getContext('2d');
  const px = style.size * frameH;
  if (!measurer) return { w: px * text.length * 0.5, h: px * 1.25 };
  measurer.font = fontOf(style, frameH);
  const lines = text.split('\n');
  return { w: Math.max(...lines.map((l) => measurer!.measureText(l).width)) + px * 0.8, h: lines.length * px * 1.25 + px * 0.4 };
}

type Placed = { x: number; y: number; scale: number; rotation: number; opacity: number };

/** Moves the canvas origin to the layer's own frame: position, turn, size and opacity, all around its centre. */
function place(ctx: CanvasRenderingContext2D, t: Placed, width: number, height: number): void {
  ctx.translate(width / 2 + t.x * width, height / 2 + t.y * height);
  ctx.rotate((t.rotation * Math.PI) / 180);
  ctx.scale(t.scale, t.scale);
  ctx.translate(-width / 2, -height / 2);
  ctx.globalAlpha = Math.min(1, Math.max(0, t.opacity));
}

/** The largest scratch canvas side: a picture at actual size can be bigger than the canvas it is placed on. */
const MAX_SCRATCH = 8192;

/** One video layer through its effects: straight to the canvas when it has none, otherwise via scratch canvases. */
function drawVideo(ctx: CanvasRenderingContext2D, item: { frame: PictureFrame; source: VideoSource; stages: Stage[] }, width: number, height: number, projectW: number): void {
  // The picture is drawn at its own size and proportions: scale 1 is one video pixel per project pixel, whatever the canvas
  // is, so changing the canvas size never stretches or resizes a clip. (width/height is the buffer drawn to, which can be
  // smaller than the project during preview, so the picture is measured in buffer units: native size * buffer/project.)
  const { width: sw, height: sh } = displaySize(item.source.info);
  const k = width / projectW;
  const bw = sw * k;
  const bh = sh * k;
  const rotation = item.source.info.rotation;
  const { stages } = item;
  const first = stages[0];
  if (!first) { drawUpright(ctx, item.frame, width, height, rotation, { clear: false, box: { w: bw } }); return; }
  if (stages.length === 1 && first.kind === 'filter') {
    ctx.filter = first.css; // the caller restores the context afterwards
    drawUpright(ctx, item.frame, width, height, rotation, { clear: false, box: { w: bw } });
    return;
  }
  // Effects that work on pixels run on a canvas as big as the picture (not the output), so nothing is cropped before the clip's own scale applies.
  const cap = Math.min(1, MAX_SCRATCH / Math.max(bw, bh));
  const cw = Math.max(1, Math.ceil(bw * cap));
  const ch = Math.max(1, Math.ceil(bh * cap));
  let a = scratchCanvas(0, cw, ch);
  let b = scratchCanvas(1, cw, ch);
  const actx = a.getContext('2d', { willReadFrequently: true })!;
  actx.clearRect(0, 0, cw, ch);
  drawUpright(actx, item.frame, cw, ch, rotation, { clear: false, box: { w: cw } });
  const final = (): void => ctx.drawImage(a, 0, 0, cw, ch, (width - bw) / 2, (height - bh) / 2, bw, bh);
  for (const [i, stage] of stages.entries()) {
    if (stage.kind === 'key') { keyOut(a, stage.key); continue; }
    if (i === stages.length - 1) { ctx.filter = stage.css; break; } // the last filter is applied by the final draw below
    const bctx = b.getContext('2d', { willReadFrequently: true })!;
    bctx.clearRect(0, 0, cw, ch);
    bctx.filter = stage.css;
    bctx.drawImage(a, 0, 0);
    bctx.filter = 'none';
    [a, b] = [b, a];
  }
  final();
}

/**
 * Preview renderer: video and text layers with their transforms and per-clip effects. Adjustment-layer effect clips are
 * not drawn yet. The real renderer (engine milestone M3) will replace this function without changing the studio around it.
 *
 * It fetches every frame first and draws only then, so an abandoned render never leaves a
 * half-drawn or blank canvas behind.
 */
export async function renderPlan(
  ctx: CanvasRenderingContext2D,
  plan: FramePlan,
  sources: Record<Id, VideoSource>,
  isCurrent: () => boolean,
): Promise<void> {
  type Item =
    | { kind: 'video'; frame: PictureFrame; source: VideoSource; transform: Placed; stages: Stage[] }
    | { kind: 'text'; layer: Extract<FramePlan['layers'][number], { kind: 'text' }>; stages: Stage[] };
  const frameHeight = ctx.canvas.height;
  const items: Item[] = [];
  for (const layer of plan.layers) {
    if (layer.kind === 'text') { items.push({ kind: 'text', layer, stages: stagesOf(layer.effects, 'text', frameHeight) }); continue; }
    if (layer.kind !== 'video') continue;
    const source = sources[layer.mediaId];
    if (!source) continue;
    items.push({ kind: 'video', frame: await source.frames.getFrame(layer.sourceTime), source, transform: layer.transform, stages: stagesOf(layer.effects, 'video', frameHeight) }); // borrowed: draw now, never close
  }
  if (!isCurrent()) return; // a newer request replaced this one

  const { width, height } = ctx.canvas;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  for (const item of items) {
    ctx.save();
    if (item.kind === 'video') {
      place(ctx, item.transform, width, height);
      drawVideo(ctx, item, width, height, plan.width);
    } else {
      const { text, style, transform } = item.layer;
      place(ctx, transform, width, height);
      const css = item.stages.map((st) => (st.kind === 'filter' ? st.css : '')).filter(Boolean).join(' ');
      if (css) ctx.filter = css; // applied to each part (background, shadow, text); restore() below clears it
      const px = style.size * height;
      ctx.font = fontOf(style, height);
      ctx.textBaseline = 'middle';
      const lines = text.split('\n');
      const lineH = px * 1.25;
      const blockW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const top = height / 2 - ((lines.length - 1) * lineH) / 2;
      // Lines align inside the block; the block itself sits on the layer's centre.
      const align = style.align === 'start' ? 'left' : style.align === 'end' ? 'right' : 'center';
      const x = align === 'left' ? width / 2 - blockW / 2 : align === 'right' ? width / 2 + blockW / 2 : width / 2;
      ctx.textAlign = align;
      if (style.background) {
        const w = blockW + px * 0.8;
        ctx.fillStyle = style.background;
        ctx.fillRect(width / 2 - w / 2, top - lineH / 2 - px * 0.2, w, lines.length * lineH + px * 0.4);
      }
      if (style.shadow) {
        ctx.shadowColor = rgba(style.shadow.color, style.shadow.opacity);
        ctx.shadowBlur = style.shadow.blur * height;
        ctx.shadowOffsetX = style.shadow.x * height;
        ctx.shadowOffsetY = style.shadow.y * height;
      }
      if (style.stroke && style.stroke.width > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = style.stroke.width * height * 2; // half of a centred stroke is hidden under the fill
        ctx.strokeStyle = style.stroke.color;
        lines.forEach((l, i) => ctx.strokeText(l, x, top + i * lineH));
      }
      ctx.fillStyle = style.color;
      lines.forEach((l, i) => ctx.fillText(l, x, top + i * lineH));
    }
    ctx.restore();
  }
}

/** m:ss.cc */
export function formatTime(us: number): string {
  const total = Math.max(0, us) / 1e6;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const cs = Math.floor((total * 100) % 100);
  return `${m}:${String(s).padStart(2, '0')}:${String(cs).padStart(2, '0')}`;
}
