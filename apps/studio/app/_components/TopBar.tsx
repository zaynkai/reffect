'use client';

import { T } from '../_lib/strings';
import { selectCanRedo, selectCanUndo, selectProject, useStudio } from '../_state/studio';
import { RedoIcon, UndoIcon, UploadIcon } from './Icons';
import { Logo } from './Logo';
import { iconBtn } from './ui';

export function TopBar({ className = '', onImport }: { className?: string; onImport: () => void }) {
  const name = useStudio((s) => selectProject(s).name);
  const busy = useStudio((s) => s.busy);
  const canUndo = useStudio(selectCanUndo);
  const canRedo = useStudio(selectCanRedo);
  const { undo, redo } = useStudio.getState();

  return (
    <header className={`flex h-9 shrink-0 items-center gap-2 px-1 ${className}`}>
      <Logo size={20} wordmark />
      <span className="text-fg-subtle ms-2 hidden truncate text-xs sm:block">{name}</span>
      <div className="ms-auto flex items-center gap-1">
        <button type="button" aria-label={T.undo} title={`${T.undo} (Ctrl+Z)`} disabled={!canUndo} onClick={undo} className={iconBtn}><UndoIcon /></button>
        <button type="button" aria-label={T.redo} title={`${T.redo} (Ctrl+Shift+Z)`} disabled={!canRedo} onClick={redo} className={iconBtn}><RedoIcon /></button>
        <button
          type="button"
          onClick={onImport}
          disabled={busy}
          className="hover:bg-fg-muted ms-1 inline-flex h-8 items-center gap-1.5 rounded-sm bg-white px-3 text-xs font-medium text-black transition-colors disabled:opacity-60"
        >
          <UploadIcon size={14} />
          {busy ? T.importing : T.import}
        </button>
        <button type="button" disabled title="Export arrives with the export step" className="bg-raised text-fg-subtle hidden h-8 rounded-sm px-3 text-xs font-medium sm:block">
          {T.export}
        </button>
      </div>
    </header>
  );
}
