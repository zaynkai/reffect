'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { T } from '../_lib/strings';
import { XIcon } from './Icons';
import { iconBtn } from './ui';

/** A plain centred dialog. The page behind is only dimmed, never blurred: blur is expensive and this is a video editor. */
export function Modal({ title, onClose, children, maxWidth = '32rem' }: { title: string; onClose(): void; children: ReactNode; maxWidth?: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('input, button:not([data-close])')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>('input, button, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => !(el as HTMLButtonElement).disabled);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); before?.focus?.(); };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth }} className="bg-panel flex max-h-[min(42rem,92vh)] w-full flex-col rounded-xl shadow-[0_24px_64px_rgb(0_0_0/0.6)]">
        <div className="flex shrink-0 items-center justify-between ps-5 pe-3 pt-3 pb-2">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" data-close onClick={onClose} aria-label={T.close} data-tip={T.close} className={iconBtn}><XIcon size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 pb-5">{children}</div>
      </div>
    </div>
  );
}
