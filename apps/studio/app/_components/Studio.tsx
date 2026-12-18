'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { selectProject, useStudio } from '../_state/studio';
import { EmptyState } from './EmptyState';
import { ContextMenu } from './ContextMenu';
import { ResizeHandle } from './ResizeHandle';
import { TooltipLayer } from './Tooltip';
import { pickMedia, readMediaMode } from '../_lib/storage';
import { DEFAULT_PROJECT_NAME, LOCALES, T, useLocale } from '../_lib/strings';
import { SidePanel, type PanelId } from './SidePanels';
import { Preview } from './Preview';
import { Timeline } from './Timeline';
import { TopBar } from './TopBar';

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

const DEFAULT_MEDIA_W = 304; // the side column: a 56px rail card, an 8px gap and the panel card
const DEFAULT_TIMELINE_H = 240;
const MIN_MEDIA_W = 240;
const MIN_TIMELINE_H = 160;
const MIN_PREVIEW_W = 320;
const MIN_PREVIEW_H = 220;
const CHROME_H = 36 + 8 * 4; // top bar, gutters and outer padding
const LAYOUT_KEY = 'reffect.studio.layout';

function Editor() {
  const toast = useStudio((s) => s.toast);
  const importFiles = useStudio((s) => s.importFiles);
  const hasMedia = useStudio((s) => Object.keys(selectProject(s).media).length > 0);
  const busy = useStudio((s) => s.busy);
  const focus = useStudio((s) => s.focus);
  const locale = useLocale(); // re-renders everything below when the language changes
  const rtl = LOCALES[locale].dir === 'rtl';
  const projectName = useStudio((s) => selectProject(s).name);
  useEffect(() => {
    document.title = projectName === DEFAULT_PROJECT_NAME ? 'Reffect Studio' : `${projectName} · Reffect Studio`;
  }, [projectName]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = LOCALES[locale].dir;
  }, [locale]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [panel, setPanel] = useState<PanelId>('media');

  // Panel sizes: remembered between visits and always kept inside limits that fit the window.
  const [sizes, setSizes] = useState({ mediaW: DEFAULT_MEDIA_W, timelineH: DEFAULT_TIMELINE_H });
  const [win, setWin] = useState({ w: 1280, h: 800 });
  useEffect(() => {
    const measure = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    measure();
    try {
      const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null');
      if (saved && Number.isFinite(saved.mediaW) && Number.isFinite(saved.timelineH)) setSizes({ mediaW: saved.mediaW, timelineH: saved.timelineH });
    } catch { /* a blocked or corrupt store just means the defaults */ }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const saved = useRef(false);
  useEffect(() => {
    if (!saved.current) { saved.current = true; return; }
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(sizes)); } catch { /* not worth failing for */ }
  }, [sizes]);

  const mediaMax = Math.max(MIN_MEDIA_W, Math.min(win.w * 0.35, 480, win.w - 24 - MIN_PREVIEW_W));
  const timelineMax = Math.max(MIN_TIMELINE_H, Math.min(win.h * 0.6, win.h - CHROME_H - MIN_PREVIEW_H));
  const mediaW = Math.min(mediaMax, Math.max(MIN_MEDIA_W, sizes.mediaW));
  const timelineH = Math.min(timelineMax, Math.max(MIN_TIMELINE_H, sizes.timelineH));

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || document.querySelector('[aria-modal="true"]')) return; // typing, or a dialog is open in front
      const s = useStudio.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo(); }
      else if (mod && key === 'y') { e.preventDefault(); s.redo(); }
      else if (mod && key === 'a') { e.preventDefault(); s.selectAll(); }
      else if (mod && key === 'c') { e.preventDefault(); s.copy(); }
      else if (mod && key === 'x') { e.preventDefault(); s.cut(); }
      else if (mod && key === 'v') { e.preventDefault(); s.paste(); }
      else if (mod && key === 'd') { e.preventDefault(); s.duplicate(); }
      else if (!mod && key === ' ') {
        if (e.target instanceof HTMLButtonElement) return; // a focused button handles its own Space
        e.preventDefault();
        s.togglePlay();
      }
      else if (!mod && key === 's') { e.preventDefault(); s.splitAtPlayhead(); }
      else if (key === 'delete' || key === 'backspace') { e.preventDefault(); s.deleteSelected(e.shiftKey ? !s.ripple : undefined); }
      else if (!mod && key === 'm') { e.preventDefault(); s.toggleMuteAll(); }
      else if (!mod && key === 'f') { e.preventDefault(); s.toggleFocus(); }
      else if (key === 'escape' && s.focus) { e.preventDefault(); s.toggleFocus(); }
      else if (key === 'arrowleft') { e.preventDefault(); s.stepFrames(e.shiftKey ? -10 : -1); }
      else if (key === 'arrowright') { e.preventDefault(); s.stepFrames(e.shiftKey ? 10 : 1); }
      else if (!mod && (key === '=' || key === '+')) s.zoom(1.25);
      else if (!mod && key === '-') s.zoom(0.8);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The browser's own right-click menu never shows; the app's menus replace it. Text fields keep theirs (paste).
  useEffect(() => {
    const block = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('input:not([type=range]):not([type=color]), textarea')) return;
      e.preventDefault();
    };
    window.addEventListener('contextmenu', block);
    return () => window.removeEventListener('contextmenu', block);
  }, []);

  // Ctrl+wheel belongs to the timeline (smart zoom), never to the browser's page zoom.
  useEffect(() => {
    const block = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    window.addEventListener('wheel', block, { passive: false });
    return () => window.removeEventListener('wheel', block);
  }, []);

  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v)$/i.test(f.name));
    if (files.length) void importFiles(files);
  };

  const chooseFiles = () => {
    if (readMediaMode() === 'link') {
      // The browser's own picker, so the project can link to the original files instead of copying them.
      void pickMedia(true).then((picked) => { if (picked.length) void importFiles(picked.map((p) => p.file), picked.map((p) => p.handle)); });
      return;
    }
    fileInput.current?.click();
  };

  return (
    <div
      className={`bg-canvas flex h-dvh flex-col gap-2 p-2 ${hasMedia ? 'md:grid md:gap-0' : ''}`}
      style={hasMedia ? (focus
        ? { gridTemplateColumns: '0px 0px minmax(0,1fr)', gridTemplateRows: 'auto 8px minmax(0,1fr) 0px 0px' } // full preview: only the picture is left
        : { gridTemplateColumns: `${mediaW}px 8px minmax(0,1fr)`, gridTemplateRows: `auto 8px minmax(0,1fr) 8px ${timelineH}px` }) : undefined}
      onDragOver={(e) => { e.preventDefault(); if (hasFiles(e)) setDragging(true); }}
      onDragLeave={(e) => { if (!e.relatedTarget) setDragging(false); }}
      onDrop={onDrop}
    >
      <input
        ref={fileInput}
        id="studio-file-input"
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.m4v,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void importFiles(files);
        }}
      />
      <TopBar className="md:[grid-area:1/1/2/4]" onImport={chooseFiles} minimal={!hasMedia} />
      {hasMedia ? (
        <>
          <SidePanel panel={panel} onPanel={setPanel} onImport={chooseFiles} className={`hidden md:[grid-area:3/1/4/2] md:flex ${focus ? 'hidden!' : ''}`} />
          <ResizeHandle orientation="vertical" rtl={rtl} value={mediaW} min={MIN_MEDIA_W} max={mediaMax} label={T.resizeMedia} className={`md:[grid-area:3/2/4/3] ${focus ? 'hidden!' : ''}`} onChange={(v) => setSizes((s) => ({ ...s, mediaW: v }))} onReset={() => setSizes((s) => ({ ...s, mediaW: DEFAULT_MEDIA_W }))} />
          <Preview className="md:[grid-area:3/3/4/4]" />
          <ResizeHandle orientation="horizontal" invert value={timelineH} min={MIN_TIMELINE_H} max={timelineMax} label={T.resizeTimeline} className={`md:[grid-area:4/1/5/4] ${focus ? 'hidden!' : ''}`} onChange={(v) => setSizes((s) => ({ ...s, timelineH: v }))} onReset={() => setSizes((s) => ({ ...s, timelineH: DEFAULT_TIMELINE_H }))} />
          <Timeline className={`md:[grid-area:5/1/6/4] ${focus ? 'hidden!' : ''}`} onPick={() => setPanel('nodes')} />
        </>
      ) : (
        <EmptyState onImport={chooseFiles} dragging={dragging} busy={busy} />
      )}
      <TooltipLayer />
      <ContextMenu />
      {toast && (
        <div role="status" className="bg-raised text-fg pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-sm px-4 py-2 text-xs shadow-[0_12px_40px_rgb(0_0_0/0.7)]">
          {toast}
        </div>
      )}
    </div>
  );
}

/** Opens the saved project from the address, keeps it saved while it is open, and shows the editor once it is loaded. */
export default function Studio({ projectId }: { projectId: string }) {
  const loadState = useStudio((s) => s.loadState);
  const locale = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = LOCALES[locale].dir;
  }, [locale]);

  useEffect(() => {
    void useStudio.getState().openProject(projectId);
    // A hidden tab may never come back, so save at that moment too.
    const hide = () => { if (document.visibilityState === 'hidden') void useStudio.getState().flushSave(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
      void useStudio.getState().closeProject();
    };
  }, [projectId]);

  if (loadState === 'ready') return <Editor />;
  return (
    <div className="bg-canvas text-fg-muted flex h-dvh flex-col items-center justify-center gap-4 text-sm">
      {loadState === 'notfound' ? (
        <>
          <p>{T.projectNotFound}</p>
          <Link href="/" className="text-fg underline">{T.projectsTitle}</Link>
        </>
      ) : (
        <p>{T.projectOpening}</p>
      )}
      <TooltipLayer />
    </div>
  );
}
