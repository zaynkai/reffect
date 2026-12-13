'use client';

import { useEffect, useRef, useState } from 'react';
import { LOCALES, setLocale, T, useLocale, type Locale } from '../_lib/strings';
import { CheckIcon, SettingsIcon } from './Icons';
import { iconBtn, sectionLabel } from './ui';

const MENU_W = 256;

/** The gear in the header. Everything that is a preference lives in this one popup; today that is the language. */
export function SettingsMenu() {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); } };
    const away = () => setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
    };
  }, [open]);

  const toggle = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) {
      const rtl = document.documentElement.dir === 'rtl';
      const left = rtl ? r.left : r.right - MENU_W; // opens away from the edge the button sits near
      setPos({ left: Math.min(Math.max(8, left), window.innerWidth - MENU_W - 8), top: r.bottom + 8 });
    }
    setOpen((o) => !o);
  };

  return (
    <>
      <button ref={button} type="button" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={T.settings} data-tip={T.settings} className={iconBtn}>
        <SettingsIcon />
      </button>
      {open && (
        <div
          ref={menu}
          role="dialog"
          aria-label={T.settings}
          style={{ left: pos.left, top: pos.top, width: MENU_W }}
          className="bg-panel fixed z-50 flex flex-col gap-4 rounded-lg p-4 shadow-[0_12px_40px_rgb(0_0_0/0.7)]"
        >
          <h2 className="text-sm font-semibold">{T.settings}</h2>
          <div role="radiogroup" aria-label={T.language} className="flex flex-col gap-2">
            <span className={sectionLabel}>{T.language}</span>
            <div className="bg-canvas flex flex-col gap-1 rounded-md p-1">
              {(Object.keys(LOCALES) as Locale[]).map((code) => {
                const on = code === locale;
                return (
                  <button
                    key={code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    lang={code}
                    onClick={() => setLocale(code)}
                    className={`flex h-9 items-center justify-between rounded-[calc(var(--radius-md)-4px)] px-3 text-sm outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${on ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg hover:bg-raised'}`}
                  >
                    {LOCALES[code].label}
                    {on && <CheckIcon size={16} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
