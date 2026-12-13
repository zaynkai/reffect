'use client';

import { T } from '../_lib/strings';
import { formatTime } from '../_lib/render';
import { selectProject, useStudio } from '../_state/studio';
import { FileIcon, FilmIcon, ImageIcon, MusicIcon, PlusIcon } from './Icons';
import { MEDIA_MIME, sectionLabel } from './ui';

const KIND = {
  video: { Icon: FilmIcon, label: () => T.kindVideo },
  image: { Icon: ImageIcon, label: () => T.kindImage },
  audio: { Icon: MusicIcon, label: () => T.kindAudio },
} as const;

export function MediaPanel({ onImport }: { onImport: () => void }) {
  // Select the stable record; deriving a new array inside a selector would re-render forever.
  const mediaById = useStudio((s) => selectProject(s).media);
  const media = Object.values(mediaById);
  const thumbs = useStudio((s) => s.thumbs);
  const add = useStudio((s) => s.addMediaToTimeline);
  const setDragMedia = useStudio((s) => s.setDragMedia);
  const openMenu = useStudio((s) => s.openMenu);
  const removeMedia = useStudio((s) => s.removeMedia);
  const busy = useStudio((s) => s.busy);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
        <h2 className={sectionLabel}>{T.media}</h2>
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
            <li
              key={m.id}
              draggable
              onDragStart={(e) => { e.dataTransfer.setData(MEDIA_MIME, m.id); e.dataTransfer.effectAllowed = 'copy'; setDragMedia(m.id); }}
              onDragEnd={() => setDragMedia(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                openMenu(e.clientX, e.clientY, [
                  { label: T.addToTimeline, onSelect: () => add(m.id) },
                  'separator',
                  { label: T.removeMedia, danger: true, onSelect: () => removeMedia(m.id) },
                ]);
              }}
            >
              <button type="button"
              onClick={() => add(m.id)} data-tip={m.name} className="hover:bg-raised flex w-full items-center gap-2.5 rounded-sm p-1.5 text-start transition-shadow duration-200 ease-standard active:cursor-grabbing">
                <span className="bg-canvas relative h-12 w-9 shrink-0 overflow-hidden rounded-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {first && <img src={first.url} alt="" className="size-full object-cover" />}
                </span>
                <span className="min-w-0">
                  <bdi dir="ltr" className="block truncate text-xs rtl:text-right">{m.name}</bdi>
                  {(() => {
                    const k = KIND[m.kind as keyof typeof KIND] ?? { Icon: FileIcon, label: () => '' };
                    return (
                      <span className="text-fg-subtle flex items-center gap-1 text-[11px] tabular-nums">
                        <span data-tip={k.label()} className="inline-flex"><k.Icon size={12} /></span>
                        <bdi>{m.durationUs ? formatTime(m.durationUs) : ''}</bdi>
                      </span>
                    );
                  })()}
                </span>
              </button>
            </li>
          );
        })}
        <li className="pt-1.5">
          <button
            type="button"
            onClick={onImport}
            disabled={busy}
            className="border-line-strong text-fg-muted hover:text-fg hover:bg-raised flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed text-xs outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] disabled:opacity-60 disabled:hover:bg-transparent"
          >
            <PlusIcon size={16} />
            {busy ? T.importing : T.addMedia}
          </button>
        </li>
      </ul>
    </div>
  );
}
