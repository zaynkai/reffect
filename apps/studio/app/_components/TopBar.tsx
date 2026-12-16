'use client';

import { projectDuration } from '@reffect/engine';
import { useState } from 'react';
import { T } from '../_lib/strings';
import { selectCanRedo, selectCanUndo, selectProject, useStudio } from '../_state/studio';
import { ExportModal } from './ExportModal';
import { SettingsButton } from './SettingsModal';
import { HelpIcon, RedoIcon, UndoIcon, UploadIcon } from './Icons';
import { Logo } from './Logo';
import { ProjectName } from './ProjectName';
import { iconBtn, pillPrimary, pillSecondary } from './ui';

// Leaves the studio, so it is the one thing here that is a real link.
const HELP_URL = process.env.NEXT_PUBLIC_HELP_URL ?? 'https://github.com/zaynkai/reffect#readme';

/** The logo in a box as wide as the side rail beneath it (56px), so the two line up. */
function LogoBox() {
  return <div className="flex h-9 w-14 shrink-0 items-center justify-center"><Logo size={20} /></div>;
}

export function TopBar({ className = '', onImport, minimal = false }: { className?: string; onImport: () => void; minimal?: boolean }) {
  const busy = useStudio((s) => s.busy);
  const duration = useStudio((s) => projectDuration(selectProject(s)));
  const [exporting, setExporting] = useState(false);
  const canUndo = useStudio(selectCanUndo);
  const canRedo = useStudio(selectCanRedo);
  const { undo, redo } = useStudio.getState();

  if (minimal) {
    return (
      <header className={`flex h-9 shrink-0 items-center ${className}`}>
        <LogoBox />
        <span className="ms-auto" />
        <SettingsButton />
        <a href={HELP_URL} target="_blank" rel="noreferrer" aria-label={T.help} data-tip={T.help} className={iconBtn}><HelpIcon /></a>
      </header>
    );
  }

  return (
    <>
    <header className={`flex h-9 shrink-0 items-center ${className}`}>
      <LogoBox />
      <div className="hidden min-w-0 sm:block"><ProjectName /></div>
      <div className="ms-auto flex items-center gap-1">
        <SettingsButton />
        <button type="button" aria-label={T.undo} data-tip={`${T.undo} (Ctrl+Z)`} disabled={!canUndo} onClick={undo} className={iconBtn}><span className="inline-flex rtl:-scale-x-100"><UndoIcon /></span></button>
        <button type="button" aria-label={T.redo} data-tip={`${T.redo} (Ctrl+Shift+Z)`} disabled={!canRedo} onClick={redo} className={iconBtn}><span className="inline-flex rtl:-scale-x-100"><RedoIcon /></span></button>
        <div className="flex items-center gap-1 px-2">
          <button type="button" onClick={onImport} disabled={busy} className={pillSecondary}>
            <UploadIcon size={14} />
            {busy ? T.importing : T.import}
          </button>
          <button type="button" disabled={duration === 0} onClick={() => setExporting(true)} data-tip={duration === 0 ? T.exportEmpty : T.exportTitle} className={`${pillPrimary} hidden sm:inline-flex`}>
            {T.export}
          </button>
        </div>
      </div>
    </header>
    {exporting && <ExportModal onClose={() => setExporting(false)} />}
    </>
  );
}
