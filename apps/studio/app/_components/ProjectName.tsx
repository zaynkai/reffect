'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { createBlankProject, deleteProject } from '../_lib/storage';
import { DEFAULT_PROJECT_NAME, T } from '../_lib/strings';
import { selectProject, useStudio } from '../_state/studio';
import { ConfirmModal } from './ConfirmModal';
import { MoreIcon } from './Icons';

const seg = 'text-fg-muted hover:text-fg inline-flex h-8 items-center text-xs outline-2 outline-transparent transition-[box-shadow,background-color,color] duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]';

/**
 * The project's name, and a menu for what can be done with the project. Two separate buttons that stay exactly where
 * they are: renaming only swaps the name for a bare text field (no fill, no outline), and the menu opens below.
 */
export function ProjectName() {
  const name = useStudio((s) => selectProject(s).name);
  const run = useStudio((s) => s.run);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();
  const more = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);

  const shown = name === DEFAULT_PROJECT_NAME ? T.untitled : name;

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
    const { openMenu: open } = useStudio.getState();
    open(document.documentElement.dir === 'rtl' ? r.right : r.left, r.bottom + 4, [
      { label: T.renameProject, onSelect: start },
      { label: T.newProject, onSelect: () => { void createBlankProject().then((id) => router.push(`/project/${id}`)); } }, // the current project is saved on the way out
      'separator',
      { label: T.deleteProject, danger: true, onSelect: () => setConfirmDelete(true) },
    ]);
  };

  return (
    <>
      <div className="flex items-center gap-0.5">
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
            className="text-fg inline-flex h-8 min-w-24 max-w-[16rem] bg-transparent px-2 text-xs shadow-none outline-none [field-sizing:content]"
          />
        ) : (
          <button type="button" onClick={start} data-tip={T.renameProject} className={`${seg} hover:bg-raised max-w-[16rem] rounded-sm px-2`}>
            <span className="truncate">{shown}</span>
          </button>
        )}
        <button ref={more} type="button" aria-haspopup="menu" aria-label={T.projectMenu} data-tip={T.projectMenu} onClick={openMenu} className={`${seg} hover:bg-raised w-8 justify-center rounded-sm`}>
          <MoreIcon size={16} />
        </button>
      </div>

      {confirmDelete && (
        <ConfirmModal
          danger
          title={T.confirmDeleteTitle}
          body={T.confirmDeleteBody}
          confirmLabel={T.confirmDelete}
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            const id = useStudio.getState().discardProject(); // leave first, so it is not saved again on the way out
            if (id) await deleteProject(id);
            router.replace('/');
          }}
        />
      )}
    </>
  );
}
