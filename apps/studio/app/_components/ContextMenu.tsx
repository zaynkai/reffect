'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useStudio } from '../_state/studio';
import { CheckIcon } from './Icons';

/** The right-click menu. Whoever asks (a clip, a media item) hands in the rows; this only draws and places them. */
export function ContextMenu() {
  const menu = useStudio((s) => s.menu);
  const close = useStudio((s) => s.closeMenu);
  const root = useRef<HTMLDivElement>(null);

  // Placed before paint: opens towards the reading direction, and never leaves the window.
  useLayoutEffect(() => {
    const el = root.current;
    if (!menu || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const left = Math.min(Math.max(8, rtl ? menu.x - width : menu.x), window.innerWidth - width - 8);
    const top = Math.min(Math.max(8, menu.y), window.innerHeight - height - 8);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.visibility = 'visible';
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      e.stopPropagation();
      const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
      if (!items.length) return;
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [menu, close]);

  if (!menu) return null;
  return (
    <div
      ref={root}
      role="menu"
      style={{ visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
      className="bg-panel fixed z-[65] min-w-48 rounded-md p-1 shadow-[0_12px_40px_rgb(0_0_0/0.7)]"
    >
      {menu.items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} role="separator" className="my-1 h-px bg-white/10" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => { close(); item.onSelect(); }}
            className={`flex h-7 w-full items-center justify-between gap-6 rounded-[calc(var(--radius-md)-4px)] px-2.5 text-start text-xs outline-none hover:bg-raised focus-visible:bg-raised disabled:opacity-40 disabled:hover:bg-transparent ${item.danger ? 'text-crimson' : 'text-fg'}`}
          >
            <span className="flex items-center gap-2">
              {item.swatch && <span aria-hidden className="size-2.5 rounded-full" style={{ background: item.swatch }} />}
              {item.label}
            </span>
            {item.checked ? <CheckIcon size={13} /> : item.hint && <bdi className="text-fg-subtle text-[11px]">{item.hint}</bdi>}
          </button>
        ),
      )}
    </div>
  );
}
