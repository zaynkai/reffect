'use client';

import { useEffect, useRef, useState } from 'react';
import { T } from '../_lib/strings';
import { useStudio, ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN } from '../_state/studio';
import { SearchIcon } from './Icons';
import { pillSecondary, sectionLabel } from './ui';

const MENU_W = 288;
const LOG_RANGE = Math.log(ZOOM_MAX / ZOOM_MIN);

/** A zoom readout that opens a small menu: slider, exact value, and fit-to-window. */
export function ZoomControl({ onFit }: { onFit: () => void }) {
  const pps = useStudio((s) => s.pxPerSecond);
  const setZoom = useStudio((s) => s.setZoom);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [pos, setPos] = useState({ left: 0, bottom: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const percent = Math.round((pps / ZOOM_DEFAULT) * 100);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    const away = () => setOpen(false);
    window.addEventListener('resize', away);
    return () => {
      window.removeEventListener('resize', away); document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const toggle = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) {
      const rtl = document.documentElement.dir === 'rtl';
      const left = rtl ? r.left : r.right - MENU_W; // grows away from the screen edge it sits near
      setPos({ left: Math.min(Math.max(8, left), window.innerWidth - MENU_W - 8), bottom: window.innerHeight - r.top + 8 });
    }
    setOpen((o) => !o);
  };

  const commit = () => {
    const n = parseFloat(draft ?? '');
    if (Number.isFinite(n) && n > 0) setZoom((n / 100) * ZOOM_DEFAULT);
    setDraft(null);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tip={T.zoom}
        className="text-fg-muted hover:text-fg hover:bg-raised inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs tabular-nums transition-shadow duration-200 ease-standard outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
      >
        <SearchIcon size={14} />
        <bdi dir="ltr">{percent}%</bdi>
      </button>
      {open && (
        <div
          ref={menu}
          role="dialog"
          aria-label={T.zoom}
          style={{ left: pos.left, bottom: pos.bottom, width: MENU_W }}
          className="bg-panel fixed z-50 flex flex-col gap-3 rounded-lg p-4 shadow-[0_12px_40px_rgb(0_0_0/0.7)]"
        >
          <span className={sectionLabel}>{T.zoom}</span>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={Math.log(pps / ZOOM_MIN) / LOG_RANGE}
              onChange={(e) => setZoom(ZOOM_MIN * Math.exp(parseFloat(e.target.value) * LOG_RANGE))}
              aria-label={T.zoom}
              style={{ '--p': `${(Math.log(pps / ZOOM_MIN) / LOG_RANGE) * 100}%` } as React.CSSProperties}
              className="min-w-0 flex-1"
            />
            <label dir="ltr" className="bg-canvas text-fg flex h-9 w-20 items-center justify-center gap-0.5 rounded-lg text-sm tabular-nums transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-cyan)]">
              <input
                inputMode="decimal"
                value={draft ?? String(percent)}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => { if (e.key === 'Enter') { commit(); e.currentTarget.blur(); } }}
                aria-label={`${T.zoom} %`}
                className="w-10 bg-transparent text-end outline-none"
              />
              <span className="text-fg-subtle">%</span>
            </label>
          </div>
          <button type="button" onClick={() => { onFit(); }} className={`${pillSecondary} w-full`}>{T.fit}</button>
          <p className="text-fg-subtle text-[11px]">{T.zoomHint}</p>
        </div>
      )}
    </>
  );
}
