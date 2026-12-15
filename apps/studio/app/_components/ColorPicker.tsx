'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { T } from '../_lib/strings';

const PRESETS = ['#FFFFFF', '#000000', '#00C2FF', '#FFC200', '#FF002C', '#00FF00', '#2563FF', '#FF7A00'];
const W = 240;

type Hsv = { h: number; s: number; v: number };

function hexToHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}

function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return `#${[f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

const normalise = (text: string): string | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const v = m[1]!.length === 3 ? m[1]!.split('').map((c) => c + c).join('') : m[1]!;
  return `#${v}`.toUpperCase();
};

/** A colour as a small swatch. It opens a picker: a saturation square, a hue strip, a hex field and the logo colours. */
export function ColorField({ label, value, onCommit }: { label: string; value: string; onCommit(hex: string): void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [hex, setHex] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const square = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const live = hsvToHex(hsv);
  const canPick = typeof window !== 'undefined' && 'EyeDropper' in window;

  useEffect(() => {
    if (!open) return;
    const down = (e: globalThis.PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); } };
    const away = () => setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', away); };
  }, [open]);

  const toggle = () => {
    if (!open) {
      setHsv(hexToHsv(value));
      const r = button.current?.getBoundingClientRect();
      if (r) {
        const rtl = document.documentElement.dir === 'rtl';
        const left = rtl ? r.left : r.right - W - 24;
        const below = r.bottom + 8 + 330 <= window.innerHeight;
        setPos({ left: Math.min(Math.max(8, left), window.innerWidth - W - 32), top: below ? r.bottom + 8 : Math.max(8, r.top - 8 - 330) });
      }
    }
    setOpen((o) => !o);
  };

  const commit = (h: Hsv) => { const next = hsvToHex(h); if (next !== value.toUpperCase()) onCommit(next); };
  const drag = (el: React.RefObject<HTMLDivElement | null>, apply: (x: number, y: number) => Hsv) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const r = el.current!.getBoundingClientRect();
      setHsv(apply(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))));
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const r = el.current!.getBoundingClientRect();
      setHsv(apply(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))));
    },
    onPointerUp: () => commit(hsv), // one undo step per gesture, not one per pixel
  });

  const applyHex = (text: string) => {
    const n = normalise(text);
    if (n) { const next = hexToHsv(n); setHsv(next); onCommit(n); }
    setHex(null);
  };

  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-fg-muted">{label}</span>
      <button
        ref={button}
        type="button"
        dir="ltr"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        className="bg-canvas flex h-8 w-24 items-center gap-2 rounded-md px-2 outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
      >
        <span className="size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25)]" style={{ background: value }} />
        <span className="text-fg tabular-nums">{value.toUpperCase()}</span>
      </button>
      {open && (
        <div
          ref={pop}
          role="dialog"
          aria-label={label}
          dir="ltr"
          style={{ left: pos.left, top: pos.top, width: W + 24 }}
          className="bg-panel fixed z-[60] flex flex-col gap-3 rounded-lg p-3 shadow-[0_12px_40px_rgb(0_0_0/0.7)]"
        >
          <div
            ref={square}
            {...drag(square, (x, y) => ({ ...hsv, s: x, v: 1 - y }))}
            className="relative h-36 w-full cursor-crosshair touch-none rounded-md"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
          >
            <span className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: live }} />
          </div>
          <div
            ref={strip}
            {...drag(strip, (x) => ({ ...hsv, h: x * 359.99 }))}
            className="relative h-3 w-full cursor-pointer touch-none rounded-full"
            style={{ background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
          >
            <span className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} />
          </div>
          <div className="flex items-center gap-2">
            <input
              value={hex ?? live}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setHex(e.target.value)}
              onBlur={() => applyHex(hex ?? live)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); e.stopPropagation(); }}
              aria-label="HEX"
              className="bg-canvas text-fg h-8 min-w-0 flex-1 rounded-md px-2 text-xs tabular-nums outline-none focus:shadow-[0_0_0_2px_var(--color-cyan)]"
            />
            {canPick && (
              <button
                type="button"
                data-tip={T.pickColor}
                aria-label={T.pickColor}
                onClick={async () => {
                  try {
                    const Dropper = (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
                    const { sRGBHex } = await new Dropper().open();
                    applyHex(sRGBHex);
                  } catch { /* closed with Esc */ }
                }}
                className="bg-canvas text-fg-muted hover:text-fg h-8 shrink-0 rounded-md px-2 text-[11px]"
              >
                {T.pickColor}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => { setHsv(hexToHsv(c)); onCommit(c); }}
                className={`size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25)] outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${live === c ? 'shadow-[0_0_0_2px_var(--color-cyan)]' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
