'use client';

import { pickMedia } from '../_lib/storage';
import { T } from '../_lib/strings';
import { formatTime } from '../_lib/render';
import { selectProject, useStudio } from '../_state/studio';
import { FileIcon, FilmIcon, ImageIcon, MusicIcon, PlusIcon } from './Icons';
import { iconBtn, MEDIA_MIME, sectionLabel } from './ui';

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
  const missing = useStudio((s) => s.missing);
  const relink = useStudio((s) => s.relinkMedia);
  const allow = useStudio((s) => s.allowLinkedAccess);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
        <h2 className={sectionLabel}>{T.media}</h2>
        <button type="button" onClick={onImport} disabled={busy} aria-label={T.addMedia} data-tip={T.addMedia} className={`${iconBtn} ms-auto`}><PlusIcon size={16} /></button>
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
              onDoubleClick={() => add(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') add(m.id); }} data-tip={m.name} className="hover:bg-raised flex w-full items-center gap-2.5 rounded-sm p-1.5 text-start transition-shadow duration-200 ease-standard active:cursor-grabbing">
                <span className="bg-canvas relative h-12 w-9 shrink-0 overflow-hidden rounded-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {first ? <img src={first.url} alt="" className="size-full object-cover" /> : m.kind === 'audio' ? <span className="text-fg-subtle flex size-full items-center justify-center"><MusicIcon size={16} /></span> : null}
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
              {missing[m.id] && (
                // The file could not be opened by itself: the browser wants access again, or the file has to be found.
                <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 text-[11px]">
                  <span className="text-crimson">{missing[m.id] === 'permission' ? T.mediaNeedsPermission : T.mediaMissing}</span>
                  <button
                    type="button"
                    onClick={() => (missing[m.id] === 'permission' ? void allow() : void pickMedia(false).then((p) => { if (p[0]) void relink(m.id, p[0]); }))}
                    className="bg-raised text-fg hover:bg-line h-7 rounded-full px-3 text-[11px] font-medium outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
                  >
                    {missing[m.id] === 'permission' ? T.mediaAllow : T.mediaLocate}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
