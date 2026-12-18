'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createBlankProject, deleteProject, duplicateProject, listProjects, renameProjectRecord, storageEstimate, type ProjectRecord } from '../_lib/storage';
import { DEFAULT_PROJECT_NAME, LOCALES, T, useLocale } from '../_lib/strings';
import { AccountNav } from './AccountNav';
import { ConfirmModal } from './ConfirmModal';
import { HelpFeedback } from './HelpFeedback';
import { FilmIcon, MoreIcon, PlusIcon } from './Icons';
import { Logo } from './Logo';
import { PromptModal } from './PromptModal';
import { pillPrimary } from './ui';

const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function duration(us: number): string {
  const s = Math.round(us / 1e6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function ago(ts: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const sec = Math.round((ts - Date.now()) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, size] of steps) if (Math.abs(sec) >= size) return rtf.format(Math.round(sec / size), unit);
  return rtf.format(0, 'second');
}

type Dialog = { kind: 'rename' | 'delete'; project: ProjectRecord } | null;

/** Every saved project of this browser: open, rename, duplicate, delete, start a new one. */
export default function ProjectsPage() {
  const router = useRouter();
  const locale = useLocale();
  const [items, setItems] = useState<ProjectRecord[] | null>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = LOCALES[locale].dir;
  }, [locale]);

  const reload = async () => {
    setItems(await listProjects().catch(() => []));
    setUsage(await storageEstimate());
  };
  useEffect(() => { void reload(); }, []);

  const posters = useMemo(() => new Map((items ?? []).filter((p) => p.poster).map((p) => [p.id, URL.createObjectURL(p.poster!)])), [items]);
  useEffect(() => () => { for (const url of posters.values()) URL.revokeObjectURL(url); }, [posters]);

  const create = async () => { router.push(`/project/${await createBlankProject()}`); };

  return (
    <div className="bg-canvas text-fg min-h-dvh">
      <header className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Logo size={22} />
        <span className="ms-auto" />
        <HelpFeedback />
        <AccountNav />
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-16 pt-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{T.projectsTitle}</h1>
          <button type="button" onClick={create} className={pillPrimary}><PlusIcon size={14} />{T.projectsCreate}</button>
        </div>

        {items === null ? (
          <p className="text-fg-subtle text-sm">{T.projectsLoading}</p>
        ) : items.length === 0 ? (
          <div className="bg-panel flex flex-col items-center gap-3 rounded-sm px-6 py-16 text-center">
            <FilmIcon size={28} />
            <h2 className="text-base font-medium">{T.projectsEmptyTitle}</h2>
            <p className="text-fg-muted max-w-sm text-sm">{T.projectsEmptyBody}</p>
            <button type="button" onClick={create} className={`${pillPrimary} mt-2`}><PlusIcon size={14} />{T.projectsCreate}</button>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {items.map((p) => (
              <li key={p.id} className="group relative">
                <Link href={`/project/${p.id}`} className="bg-panel hover:bg-raised flex flex-col overflow-hidden rounded-sm outline-2 outline-transparent transition-[background-color,box-shadow] duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">
                  <div className="bg-canvas relative flex aspect-[4/3] items-center justify-center overflow-hidden">
                    {posters.get(p.id) ? <img src={posters.get(p.id)} alt="" className="size-full object-contain" /> : <FilmIcon size={24} />}
                  </div>
                  <div className="flex flex-col gap-1 p-3">
                    <bdi dir="auto" className="truncate text-sm font-medium">{p.name === DEFAULT_PROJECT_NAME || p.name === '' ? T.untitled : p.name}</bdi>
                    <span className="text-fg-subtle text-xs">{`${T.projectsEdited} ${ago(p.updatedAt, locale)} · `}<bdi dir="ltr" className="tabular-nums">{p.durationUs > 0 ? duration(p.durationUs) : T.projectsEmpty}</bdi></span>
                  </div>
                </Link>
                <CardMenu
                  onRename={() => setDialog({ kind: 'rename', project: p })}
                  onDuplicate={async () => { await duplicateProject(p.id, (n) => `${n} (${T.projectsCopySuffix})`); await reload(); }}
                  onDelete={() => setDialog({ kind: 'delete', project: p })}
                />
              </li>
            ))}
          </ul>
        )}

        {usage && <p className="text-fg-subtle text-xs">{T.projectsStorage.replace('{used}', bytes(usage.usage)).replace('{quota}', bytes(usage.quota))}</p>}
      </main>

      {dialog?.kind === 'rename' && (
        <PromptModal
          title={T.renamePromptTitle}
          initial={dialog.project.name === DEFAULT_PROJECT_NAME ? '' : dialog.project.name}
          placeholder={T.untitled}
          onSubmit={async (name) => { await renameProjectRecord(dialog.project.id, name || DEFAULT_PROJECT_NAME); await reload(); }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmModal danger title={T.confirmDeleteTitle} body={T.confirmDeleteBody} confirmLabel={T.confirmDelete} onConfirm={async () => { await deleteProject(dialog.project.id); await reload(); }} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

/** The ⋯ on a project card. */
function CardMenu({ onRename, onDuplicate, onDelete }: { onRename(): void; onDuplicate(): void; onDelete(): void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const item = (label: string, run: () => void, danger = false) => (
    <button type="button" role="menuitem" onClick={() => { setOpen(false); run(); }} className={`hover:bg-raised flex h-9 w-full items-center rounded-sm px-3 text-start text-xs ${danger ? 'text-crimson' : 'text-fg'}`}>{label}</button>
  );
  return (
    <div ref={root} className="absolute end-2 top-2">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={T.projectMenu} onClick={() => setOpen((o) => !o)} className="bg-canvas/80 text-fg-muted hover:text-fg hover:bg-raised inline-flex size-8 items-center justify-center rounded-sm opacity-0 outline-2 outline-transparent transition-[opacity,box-shadow] duration-200 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] aria-expanded:opacity-100">
        <MoreIcon size={16} />
      </button>
      {open && (
        <div role="menu" className="bg-panel absolute end-0 top-full z-20 mt-1 flex w-44 flex-col rounded-sm p-1 shadow-[0_12px_40px_rgb(0_0_0/0.7)]">
          {item(T.renameProject, onRename)}
          {item(T.projectsDuplicate, onDuplicate)}
          {item(T.deleteProject, onDelete, true)}
        </div>
      )}
    </div>
  );
}
