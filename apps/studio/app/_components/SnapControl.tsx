'use client';

import { useEffect, useRef, useState } from 'react';
import { T } from '../_lib/strings';
import { useStudio, type SnapSettings } from '../_state/studio';
import { ChevronDownIcon, MagnetIcon } from './Icons';
import { Switch } from './Switch';
import { iconBtn, sectionLabel } from './ui';

const MENU_W = 272;

/** The timeline's magnet: one button turns it on or off, the arrow beside it chooses what it catches on and how strongly. */
export function SnapControl() {
  const snap = useStudio((s) => s.snap);
  const setSnap = useStudio((s) => s.setSnap);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const arrow = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !arrow.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); arrow.current?.focus(); } };
    const away = () => setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', away);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); window.removeEventListener('resize', away); };
  }, [open]);

  const toggleMenu = () => {
    const r = arrow.current?.getBoundingClientRect();
    if (r) {
      const rtl = document.documentElement.dir === 'rtl';
      const left = rtl ? r.right - MENU_W : r.left;
      setPos({ left: Math.min(Math.max(8, left), window.innerWidth - MENU_W - 8), top: r.bottom + 8 });
    }
    setOpen((o) => !o);
  };

  const row = (key: 'clips' | 'playhead' | 'grid', label: string) => (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className={snap.enabled ? 'text-fg' : 'text-fg-subtle'}>{label}</span>
      <Switch checked={snap[key]} onChange={(v) => setSnap({ [key]: v } as Partial<SnapSettings>)} label={label} />
    </div>
  );

  return (
    <>
      <div className="flex items-center">
        <button
          type="button"
          aria-label={T.snap}
          aria-pressed={snap.enabled}
          data-tip={`${T.snap} · ${T.snapHint}`}
          onClick={() => setSnap({ enabled: !snap.enabled })}
          className={snap.enabled ? 'bg-raised text-cyan inline-flex size-8 shrink-0 items-center justify-center rounded-sm outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]' : iconBtn}
        >
          <MagnetIcon />
        </button>
        <button ref={arrow} type="button" aria-label={T.snapOptions} aria-haspopup="dialog" aria-expanded={open} data-tip={T.snapOptions} onClick={toggleMenu} className="text-fg-muted hover:text-fg hover:bg-raised -ms-0.5 inline-flex h-8 w-5 items-center justify-center rounded-sm outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
          <ChevronDownIcon size={12} />
        </button>
      </div>
      {open && (
        <div ref={menu} role="dialog" aria-label={T.snapOptions} style={{ left: pos.left, top: pos.top, width: MENU_W }} className="bg-panel fixed z-50 flex flex-col gap-3 rounded-sm p-4 shadow-[0_12px_40px_rgb(0_0_0/0.7)]">
          <span className={sectionLabel}>{T.snap}</span>
          {row('clips', T.snapClips)}
          {row('playhead', T.snapPlayhead)}
          {row('grid', T.snapGrid)}
          <label className="flex flex-col gap-2 text-xs">
            <span className="flex items-center justify-between"><span className="text-fg-muted">{T.snapStrength}</span><bdi dir="ltr" className="text-fg-subtle tabular-nums">{snap.strength}px</bdi></span>
            <input
              type="range"
              min={2}
              max={24}
              step={1}
              value={snap.strength}
              onChange={(e) => setSnap({ strength: Number(e.target.value) })}
              style={{ '--p': `${((snap.strength - 2) / 22) * 100}%` } as React.CSSProperties}
            />
          </label>
          <p className="text-fg-subtle text-[11px]">{T.snapHint}</p>
        </div>
      )}
    </>
  );
}
