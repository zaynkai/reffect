'use client';

import { useRef, useState } from 'react';
import { DEFAULT_PROJECT_NAME, T } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { ConfirmModal } from './ConfirmModal';
import { MoreIcon } from './Icons';

const seg = 'text-fg-muted hover:text-fg inline-flex h-8 items-center text-xs outline-2 outline-transparent transition-[box-shadow,background-color,color,border-radius] duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]';

/**
 * The project's name, and a menu for what can be done with the project. Two separate buttons; while one is active
 * (renaming, or the menu is open) they close up into one shape with matching corners.
 */
export function ProjectName() {
  const name = useStudio((s) => selectProject(s).name);
  const run = useStudio((s) => s.run);
  const menuOpen = useStudio((s) => s.menu !== null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [pinned, setPinned] = useState(false); // this component opened the menu
  const [confirm, setConfirm] = useState<'new' | 'delete' | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);

  const shown = name === DEFAULT_PROJECT_NAME ? T.untitled : name;
  const joined = editing || (pinned && menuOpen);

  const start = () => { cancelled.current = false; setDraft(name === DEFAULT_PROJECT_NAME ? '' : name); setEditing(true); };
  const commit = () => {
    setEditing(false);
    if (cancelled.current) return;
    const next = draft.trim() || DEFAULT_PROJECT_NAME;
    if (next !== name) run({ type: 'renameProject', name: next });
  };

  const openMenu = () => {
    const r = more.current?.getBoundingClientRect();
    if (!r) return;
    setPinned(true);
    const { openMenu: open } = useStudio.getState();
    open(document.documentElement.dir === 'rtl' ? r.right : r.left, r.bottom + 4, [
      { label: T.renameProject, onSelect: start },
      { label: T.newProject, onSelect: () => setConfirm('new') },
      'separator',
      { label: T.deleteProject, danger: true, onSelect: () => setConfirm('delete') },
    ]);
  };

  return (
    <>
      <div className={`flex items-center transition-[gap] duration-200 ${joined ? 'gap-0' : 'gap-0.5'}`}>
        {editing ? (
          <input
            autoFocus
            dir="auto"
            value={draft}
            maxLength={80}
            placeholder={T.untitled}
            aria-label={T.projectName}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
            }}
            style={{ width: `${Math.min(28, Math.max(8, draft.length + 2))}ch` }}
            className={`${seg} bg-raised text-fg rounded-s-sm rounded-e-none px-2 outline-none`}
          />
        ) : (
          <button type="button" onClick={start} data-tip={T.renameProject} className={`${seg} max-w-[16rem] px-2 ${joined ? 'bg-raised rounded-s-sm rounded-e-none' : 'hover:bg-raised rounded-sm'}`}>
            <span className="truncate">{shown}</span>
          </button>
        )}
        <button
          ref={more}
          type="button"
          aria-haspopup="menu"
          aria-expanded={pinned && menuOpen}
          aria-label={T.projectMenu}
          data-tip={T.projectMenu}
          onClick={openMenu}
          className={`${seg} w-8 justify-center ${joined ? 'bg-raised rounded-e-sm rounded-s-none' : 'hover:bg-raised rounded-sm'}`}
        >
          <MoreIcon size={16} />
        </button>
      </div>

      {confirm === 'delete' && <ConfirmModal danger title={T.confirmDeleteTitle} body={T.confirmDeleteBody} confirmLabel={T.confirmDelete} onConfirm={() => useStudio.getState().resetProject()} onClose={() => setConfirm(null)} />}
      {confirm === 'new' && <ConfirmModal title={T.confirmNewTitle} body={T.confirmNewBody} confirmLabel={T.newProject} onConfirm={() => useStudio.getState().resetProject()} onClose={() => setConfirm(null)} />}
    </>
  );
}
