'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  /** 'vertical' is an upright bar that changes a width; 'horizontal' is a flat bar that changes a height. */
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  /** Dragging towards the start of the axis grows the panel (the timeline grows when the bar moves up). */
  invert?: boolean;
  label: string;
  /** The page is right-to-left: a vertical bar then grows its panel when dragged to the left. */
  rtl?: boolean;
  onChange(value: number): void;
  onReset(): void;
  className?: string;
}

/** A thin gutter with three dots. Drag it, use the arrow keys, or double-click to reset. */
export function ResizeHandle({ orientation, value, min, max, invert = false, label, rtl = false, onChange, onReset, className = '' }: Props) {
  const vertical = orientation === 'vertical';
  const start = useRef<{ pos: number; value: number } | null>(null);
  const [active, setActive] = useState(false);
  const [hit, setHit] = useState(false); // pushing against min or max: the dots turn red
  const clamp = (n: number) => Math.round(Math.min(max, Math.max(min, n)));

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { pos: vertical ? e.clientX : e.clientY, value };
    setActive(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s) return;
    const delta = ((vertical ? e.clientX : e.clientY) - s.pos) * (invert ? -1 : 1) * (vertical && rtl ? -1 : 1);
    const raw = s.value + delta;
    setHit(raw < min || raw > max);
    onChange(clamp(raw));
  };
  const up = () => { start.current = null; setActive(false); setHit(false); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const grow = vertical ? (rtl ? 'ArrowLeft' : 'ArrowRight') : 'ArrowUp';
    const shrink = vertical ? (rtl ? 'ArrowRight' : 'ArrowLeft') : 'ArrowDown';
    if (e.key !== grow && e.key !== shrink) return;
    e.preventDefault();
    e.stopPropagation(); // arrows step frames elsewhere; here they resize
    const raw = value + (e.key === grow ? 16 : -16);
    setHit(raw < min || raw > max);
    onChange(clamp(raw));
  };

  return (
    <div className={`relative hidden md:block ${className}`}>
      <div
        role="separator"
        aria-orientation={vertical ? 'vertical' : 'horizontal'}
        aria-label={label}
        aria-valuenow={Math.round(value)}
        aria-valuemin={Math.round(min)}
        aria-valuemax={Math.round(max)}
        tabIndex={0}
        data-tip={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={onReset}
        onKeyDown={key}
        onKeyUp={() => setHit(false)}
        className={`group absolute z-10 flex touch-none items-center justify-center rounded-full outline-none select-none ${
          vertical ? '-inset-x-1 inset-y-0 cursor-col-resize flex-col' : '-inset-y-1 inset-x-0 cursor-row-resize'
        }`}
      >
        <span className={`flex gap-[3px] ${vertical ? 'flex-col' : 'flex-row'}`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={`size-[3px] rounded-full ${hit ? 'bg-crimson' : active ? 'bg-cyan' : 'bg-white/25 group-hover:bg-white/60 group-focus-visible:bg-cyan'}`} />
          ))}
        </span>
      </div>
    </div>
  );
}
