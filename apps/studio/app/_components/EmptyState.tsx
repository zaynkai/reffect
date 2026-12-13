'use client';

import { T } from '../_lib/strings';
import { UploadIcon } from './Icons';
import { useStudio } from '../_state/studio';

/** Shown until the project has at least one video: same card language as the site's sign-in. */
export function EmptyState({ onImport, dragging, busy }: { onImport: () => void; dragging: boolean; busy: boolean }) {
  const name = useStudio((s) => s.draftName);
  const setName = useStudio((s) => s.setDraftName);
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center p-4">
      <div className={`bg-bg flex w-full max-w-md flex-col items-center rounded-xl px-8 py-10 text-center transition-shadow duration-200 ease-standard ${dragging ? 'shadow-[0_0_0_2px_var(--color-cyan)]' : ''}`}>
        <h1 className="text-xl font-semibold">{T.newProject}</h1>
        <p className="text-fg-subtle mt-2 text-sm">{T.newProjectHint}</p>
        <label className="mt-8 flex w-full flex-col gap-2 text-start">
          <span className="text-fg-muted text-xs">{T.projectName}</span>
          <input
            value={name}
            maxLength={80}
            placeholder={T.untitled}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !busy) onImport(); }}
            className="bg-canvas text-fg placeholder:text-fg-subtle h-12 w-full rounded-xl px-4 text-sm outline-none transition-shadow duration-200 ease-standard focus:shadow-[0_0_0_2px_var(--color-cyan)]"
          />
        </label>
        <button
          type="button"
          onClick={onImport}
          disabled={busy}
          className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white font-medium text-black transition-shadow duration-200 ease-standard outline-2 outline-transparent hover:bg-fg-muted focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] disabled:cursor-default disabled:opacity-60"
        >
          <UploadIcon size={18} />
          {busy ? T.importing : T.chooseVideo}
        </button>
        <p className="text-fg-subtle mt-4 text-xs">{T.dropHint}</p>
        <p className="text-fg-subtle mt-1 text-[11px]">{T.formats}</p>
      </div>
    </main>
  );
}
