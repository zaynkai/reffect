'use client';

import { T } from '../_lib/strings';
import { useStudio } from '../_state/studio';
import { FilmIcon, NodesIcon, SparklesIcon, TextIcon } from './Icons';
import { MediaPanel } from './MediaPanel';
import { NodesPanel } from './NodesPanel';
import { sectionCard, sectionLabel } from './ui';

export type PanelId = 'media' | 'text' | 'effects' | 'nodes';

const TABS: { id: PanelId; label: () => string; Icon: typeof FilmIcon }[] = [
  { id: 'media', label: () => T.media, Icon: FilmIcon },
  { id: 'text', label: () => T.navText, Icon: TextIcon },
  { id: 'effects', label: () => T.navEffects, Icon: SparklesIcon },
  { id: 'nodes', label: () => T.navNodes, Icon: NodesIcon },
];

/** The side card: an icon rail, a 1px stroke, and whichever panel the rail picked. */
export function SidePanel({ panel, onPanel, onImport, className = '' }: { panel: PanelId; onPanel(id: PanelId): void; onImport(): void; className?: string }) {
  return (
    <aside className={`${sectionCard} ${className}`}>
      <div className="flex min-h-0 flex-1">
        <nav role="tablist" aria-orientation="vertical" className="border-line flex w-14 shrink-0 flex-col items-center gap-1 border-e p-2">
          {TABS.map(({ id, label, Icon }) => {
            const on = id === panel;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={label()}
                data-tip={label()}
                onClick={() => onPanel(id)}
                className={`inline-flex size-10 items-center justify-center rounded-sm outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${on ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg hover:bg-raised'}`}
              >
                <Icon size={20} />
              </button>
            );
          })}
        </nav>
        <div role="tabpanel" className="flex min-h-0 min-w-0 flex-1 flex-col">
          {panel === 'media' && <MediaPanel onImport={onImport} />}
          {panel === 'text' && <TextPanel />}
          {panel === 'effects' && <SoonPanel panel="effects" />}
          {panel === 'nodes' && <NodesPanel />}
        </div>
      </div>
    </aside>
  );
}

function TextPanel() {
  const addText = useStudio((s) => s.addText);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
        <h2 className={sectionLabel}>{T.navText}</h2>
      </div>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <button
          type="button"
          onClick={addText}
          className="border-line-strong text-fg-muted hover:text-fg hover:bg-raised flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed text-xs outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
        >
          <TextIcon size={16} />
          {T.addText}
        </button>
        <p className="text-fg-subtle px-1 text-xs">{T.addTextHint}</p>
      </div>
    </div>
  );
}

/** Effects live here once their tools exist; until then the panel says so plainly. */
function SoonPanel({ panel }: { panel: 'effects' }) {
  const tab = TABS.find((t) => t.id === panel)!;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center ps-3 pe-1.5">
        <h2 className={sectionLabel}>{tab.label()}</h2>
      </div>
      <div className="text-fg-subtle flex flex-1 flex-col items-center justify-center gap-2 px-4 pb-6 text-center text-xs">
        <tab.Icon size={22} />
        <span className="text-fg-muted text-sm">{T.comingSoon}</span>
        {T.comingSoonHint}
      </div>
    </div>
  );
}
