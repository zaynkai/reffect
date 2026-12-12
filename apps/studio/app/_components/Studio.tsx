'use client';

import { useEffect, useRef, type DragEvent } from 'react';
import { selectProject, useStudio } from '../_state/studio';
import { MediaPanel } from './MediaPanel';
import { Preview } from './Preview';
import { Timeline } from './Timeline';
import { TopBar } from './TopBar';

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export default function Studio() {
  const toast = useStudio((s) => s.toast);
  const importFiles = useStudio((s) => s.importFiles);
  const hasMedia = useStudio((s) => Object.keys(selectProject(s).media).length > 0);
  const fileInput = useRef<HTMLInputElement>(null);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const s = useStudio.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo(); }
      else if (mod && key === 'y') { e.preventDefault(); s.redo(); }
      else if (!mod && key === ' ') {
        if (e.target instanceof HTMLButtonElement) return; // a focused button handles its own Space
        e.preventDefault();
        s.togglePlay();
      }
      else if (!mod && key === 's') { e.preventDefault(); s.splitAtPlayhead(); }
      else if (key === 'delete' || key === 'backspace') { e.preventDefault(); s.deleteSelected(); }
      else if (key === 'arrowleft') { e.preventDefault(); s.stepFrames(e.shiftKey ? -10 : -1); }
      else if (key === 'arrowright') { e.preventDefault(); s.stepFrames(e.shiftKey ? 10 : 1); }
      else if (!mod && (key === '=' || key === '+')) s.zoom(1.25);
      else if (!mod && key === '-') s.zoom(0.8);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v)$/i.test(f.name));
    if (files.length) void importFiles(files);
  };

  const chooseFiles = () => fileInput.current?.click();

  return (
    <div
      className="bg-canvas flex h-dvh flex-col gap-2 p-2 md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_15rem]"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <input
        ref={fileInput}
        id="studio-file-input"
        type="file"
        accept="video/*,.mp4,.mov,.m4v"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void importFiles(files);
        }}
      />
      <TopBar className="md:col-span-2" onImport={chooseFiles} />
      <MediaPanel className="hidden md:flex" onImport={chooseFiles} />
      <Preview hasMedia={hasMedia} onImport={chooseFiles} />
      <Timeline className="md:col-span-2" />
      {toast && (
        <div role="status" className="bg-raised text-fg pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-sm px-4 py-2 text-xs shadow-[0_12px_40px_rgb(0_0_0/0.7)]">
          {toast}
        </div>
      )}
    </div>
  );
}
