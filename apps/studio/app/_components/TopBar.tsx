'use client';

import { projectDuration } from '@reffect/engine';
import { useState } from 'react';
import { DEFAULT_PROJECT_NAME, T } from '../_lib/strings';
import { selectCanRedo, selectCanUndo, selectProject, useStudio } from '../_state/studio';
import { ExportModal } from './ExportModal';
import { SettingsButton } from './SettingsModal';
import { HelpIcon, RedoIcon, UndoIcon, UploadIcon } from './Icons';
import { Logo } from './Logo';
import { iconBtn, pillPrimary, pillSecondary } from './ui';

// Leaves the studio, so it is the one thing here that is a real link.
const HELP_URL = process.env.NEXT_PUBLIC_HELP_URL ?? 'https://github.com/zaynkai/reffect#readme';

export function TopBar({ className = '', onImport, minimal = false }: { className?: string; onImport: () => void; minimal?: boolean }) {
  const busy = useStudio((s) => s.busy);
  const name = useStudio((s) => selectProject(s).name);
  const duration = useStudio((s) => projectDuration(selectProject(s)));
  const [exporting, setExporting] = useState(false);
  const canUndo = useStudio(selectCanUndo);
  const canRedo = useStudio(selectCanRedo);
  const { undo, redo } = useStudio.getState();

  if (minimal) {
    return (
      <header className={`flex h-9 shrink-0 items-center gap-2 px-2 ${className}`}>
        <Logo size={20} />
        <span className="ms-auto" />
        <SettingsButton />
        <a href={HELP_URL} target="_blank" rel="noreferrer" aria-label={T.help} data-tip={T.help} className={iconBtn}><HelpIcon /></a>
      </header>
    );
  }

  return (
    <>
    <header className={`flex h-9 shrink-0 items-center gap-2 px-2 ${className}`}>
      <Logo size={20} />
      <span className="text-fg-subtle hidden truncate text-xs sm:block">{name === DEFAULT_PROJECT_NAME ? T.untitled : name}</span>
      <div className="ms-auto flex items-center gap-1">
        <SettingsButton />
        <button type="button" aria-label={T.undo} data-tip={`${T.undo} (Ctrl+Z)`} disabled={!canUndo} onClick={undo} className={iconBtn}><span className="inline-flex rtl:-scale-x-100"><UndoIcon /></span></button>
        <button type="button" aria-label={T.redo} data-tip={`${T.redo} (Ctrl+Shift+Z)`} disabled={!canRedo} onClick={redo} className={iconBtn}><span className="inline-flex rtl:-scale-x-100"><RedoIcon /></span></button>
        <button type="button" onClick={onImport} disabled={busy} className={`${pillSecondary} ms-1`}>
          <UploadIcon size={14} />
          {busy ? T.importing : T.import}
        </button>
        <button type="button" disabled={duration === 0} onClick={() => setExporting(true)} data-tip={duration === 0 ? T.exportEmpty : T.exportTitle} className={`${pillPrimary} hidden sm:inline-flex`}>
          {T.export}
        </button>
      </div>
    </header>
    {exporting && <ExportModal onClose={() => setExporting(false)} />}
    </>
  );
}
