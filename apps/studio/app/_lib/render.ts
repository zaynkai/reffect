import type { ChromaKey, FramePlan, Id } from '@reffect/engine';
import { drawUpright, type PictureFrame, type VideoSource } from '@reffect/engine/host';

/** One scratch canvas, reused: the keyed picture is built here, then drawn through the clip's transform. */
let scratch: HTMLCanvasElement | null = null;

/** Turns pixels near the key colour transparent, with a soft edge, and pulls the key colour's spill out of what stays. */
function keyOut(canvas: HTMLCanvasElement, key: ChromaKey): void {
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

/**
 * Preview renderer: video and text layers with their transforms. Effects arrive with the real
 * renderer (engine milestone M3), which will replace this function without changing the studio around it.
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
  type Item = { kind: 'video'; frame: PictureFrame; source: VideoSource; transform: Placed; chroma: ChromaKey | null } | { kind: 'text'; layer: Extract<FramePlan['layers'][number], { kind: 'text' }> };
  const items: Item[] = [];
  for (const layer of plan.layers) {
    if (layer.kind === 'text') { items.push({ kind: 'text', layer }); continue; }
    if (layer.kind !== 'video') continue;
    const source = sources[layer.mediaId];
    if (!source) continue;
    items.push({ kind: 'video', frame: await source.frames.getFrame(layer.sourceTime), source, transform: layer.transform, chroma: layer.chroma }); // borrowed: draw now, never close
  }
  if (!isCurrent()) return; // a newer request replaced this one

  const { width, height } = ctx.canvas;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  for (const item of items) {
    ctx.save();
    if (item.kind === 'video') {
      place(ctx, item.transform, width, height);
      if (item.chroma) {
        if (!scratch) scratch = document.createElement('canvas');
        if (scratch.width !== width || scratch.height !== height) { scratch.width = width; scratch.height = height; }
        const sctx = scratch.getContext('2d', { willReadFrequently: true })!;
        sctx.clearRect(0, 0, width, height);
        drawUpright(sctx, item.frame, width, height, item.source.info.rotation, { clear: false });
        keyOut(scratch, item.chroma);
        ctx.drawImage(scratch, 0, 0);
      } else {
        drawUpright(ctx, item.frame, width, height, item.source.info.rotation, { clear: false });
      }
    } else {
      const { text, style, transform } = item.layer;
      place(ctx, transform, width, height);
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
