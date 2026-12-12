'use client';

import { T } from '../_lib/strings';
import { formatTime } from '../_lib/render';
import { selectProject, useStudio } from '../_state/studio';
import { FilmIcon, PlusIcon } from './Icons';
import { iconBtn, sectionCard, sectionLabel } from './ui';

export function MediaPanel({ className = '', onImport }: { className?: string; onImport: () => void }) {
  // Select the stable record; deriving a new array inside a selector would re-render forever.
  const mediaById = useStudio((s) => selectProject(s).media);
  const media = Object.values(mediaById);
  const thumbs = useStudio((s) => s.thumbs);
  const add = useStudio((s) => s.addMediaToTimeline);

  return (
    <aside className={`${sectionCard} ${className}`} aria-label={T.media}>
      <div className="flex h-10 shrink-0 items-center justify-between ps-3 pe-1.5">
        <h2 className={sectionLabel}>{T.media}</h2>
        <button type="button" onClick={onImport} aria-label={T.import} className={iconBtn}><PlusIcon size={16} /></button>
      </div>
      <ul className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-1.5 pb-1.5">
        {media.length === 0 && (
          <li className="text-fg-subtle flex flex-col items-center gap-2 px-4 py-8 text-center text-xs">
            <FilmIcon size={22} />
            {T.emptyTitle}
          </li>
        )}
        {media.map((m) => {
          const first = thumbs[m.id]?.[0];
          return (
            <li key={m.id}>
              <button type="button" onClick={() => add(m.id)} title={T.addToTimeline} className="hover:bg-raised flex w-full items-center gap-2.5 rounded-sm p-1.5 text-start transition-colors">
                <span className="bg-bg relative h-12 w-9 shrink-0 overflow-hidden rounded-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {first && <img src={first.url} alt="" className="size-full object-cover" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs">{m.name}</span>
                  <span className="text-fg-subtle block text-[11px] tabular-nums">{m.durationUs ? formatTime(m.durationUs) : ''}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
