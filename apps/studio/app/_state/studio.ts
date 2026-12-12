import { create } from 'zustand';
import {
  canRedo, canUndo, commit, commitAll, createHistory, createProject, findClip, IDENTITY_TRANSFORM,
  projectDuration, redo, seconds, snapToFrame, undo,
  type Command, type History, type Id, type Project, type Us, type VideoClip,
} from '@reffect/engine';
import { openVideoSource, type VideoSource } from '@reffect/engine/host';
import { displaySize } from '@reffect/engine/media';
import { T } from '../_lib/strings';

export interface ThumbUrl {
  timeUs: Us;
  url: string;
}

interface StudioState {
  history: History;
  /** Opened media, by media id. Not part of the project: re-opened from storage later. */
  sources: Record<Id, VideoSource>;
  thumbs: Record<Id, ThumbUrl[]>;
  playhead: Us;
  selection: Id | null;
  pxPerSecond: number;
  busy: boolean;
  playing: boolean;
  toast: string | null;

  importFiles(files: File[]): Promise<void>;
  addMediaToTimeline(mediaId: Id): void;
  /** Applies commands as one undo step. Returns false (and shows why) when the engine refuses. */
  run(cmds: Command | Command[]): boolean;
  undo(): void;
  redo(): void;
  seek(t: Us): void;
  stepFrames(n: number): void;
  play(): void;
  pause(): void;
  togglePlay(): void;
  select(id: Id | null): void;
  splitAtPlayhead(): void;
  deleteSelected(): void;
  zoom(factor: number): void;
  showToast(message: string): void;
}

const newId = () => crypto.randomUUID();
const fps = (p: Project) => p.settings.fps;
const clampTime = (p: Project, t: Us) => Math.min(Math.max(0, t), Math.max(0, projectDuration(p) - Math.round(1e6 / fps(p))));

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let raf = 0;

export const useStudio = create<StudioState>((set, get) => {
  const apply = (history: History) => {
    const { selection, playhead } = get();
    const p = history.present;
    set({
      history,
      selection: selection && findClip(p, selection) ? selection : null,
      playhead: clampTime(p, playhead),
    });
  };

  return {
    history: createHistory(createProject({ id: newId(), name: T.untitled })),
    sources: {},
    thumbs: {},
    playhead: 0,
    selection: null,
    pxPerSecond: 80,
    busy: false,
    playing: false,
    toast: null,

    showToast(message) {
      clearTimeout(toastTimer);
      set({ toast: message });
      toastTimer = setTimeout(() => set({ toast: null }), 3500);
    },

    run(cmds) {
      const r = commitAll(get().history, Array.isArray(cmds) ? cmds : [cmds]);
      if (!r.ok) { get().showToast(r.error.message); return false; }
      apply(r.value);
      return true;
    },

    async importFiles(files) {
      set({ busy: true });
      try {
        for (const file of files) {
          const opened = await openVideoSource(await file.arrayBuffer(), { prefetch: 12, cacheSize: 28 });
          if (!opened.ok) { get().showToast(`${file.name}: ${opened.error.message}`); continue; }
          const source = opened.value;
          const { info } = source;
          const shown = displaySize(info);
          const mediaId = newId();
          const project = get().history.present;
          const track = project.tracks.find((t) => t.kind === 'video');
          const trackId = track?.id ?? newId();
          const start = track ? Math.max(0, ...track.clips.map((c) => c.start + c.duration)) : 0;
          const clip: VideoClip = {
            id: newId(), kind: 'video', mediaId, start, duration: info.durationUs,
            sourceStart: 0, speed: 1, volume: 1, transform: IDENTITY_TRANSFORM,
          };
          const cmds: Command[] = [
            { type: 'addMedia', media: { id: mediaId, kind: 'video', name: file.name, durationUs: info.durationUs, width: shown.width, height: shown.height, hasAudio: false } },
            ...(track ? [] : [{ type: 'addTrack', trackId, kind: 'video' } as const]),
            { type: 'addClip', trackId, clip },
          ];
          if (!get().run(cmds)) { source.dispose(); continue; }
          set((s) => ({ sources: { ...s.sources, [mediaId]: source }, selection: clip.id, playhead: start }));
          void makeThumbs(mediaId, source);
        }
      } finally {
        set({ busy: false });
      }
    },

    addMediaToTimeline(mediaId) {
      const { history, sources } = get();
      const media = history.present.media[mediaId];
      const source = sources[mediaId];
      if (!media || !source) return;
      const track = history.present.tracks.find((t) => t.kind === 'video');
      if (!track) return;
      const start = Math.max(0, ...track.clips.map((c) => c.start + c.duration));
      const clip: VideoClip = {
        id: newId(), kind: 'video', mediaId, start, duration: source.info.durationUs,
        sourceStart: 0, speed: 1, volume: 1, transform: IDENTITY_TRANSFORM,
      };
      if (get().run({ type: 'addClip', trackId: track.id, clip })) set({ selection: clip.id, playhead: start });
    },

    undo() { apply(undo(get().history)); },
    redo() { apply(redo(get().history)); },

    seek(t) {
      if (get().playing) get().pause(); // scrubbing or stepping takes over from playback
      const p = get().history.present;
      set({ playhead: clampTime(p, snapToFrame(t, fps(p))) });
    },

    stepFrames(n) {
      const p = get().history.present;
      get().seek(get().playhead + Math.round((n * 1e6) / fps(p)));
    },

    play() {
      const s = get();
      const p = s.history.present;
      const end = projectDuration(p);
      const frame = Math.round(1e6 / fps(p));
      if (s.playing || end <= frame) return;
      const from = s.playhead >= end - frame ? 0 : s.playhead; // at the end, play again from the start
      set({ playing: true, playhead: from });
      const t0 = performance.now();
      // Silent for now: the wall clock drives the playhead. Audio and its master clock arrive with the player milestone.
      const tick = (now: number) => {
        if (!get().playing) return;
        const proj = get().history.present;
        const last = projectDuration(proj) - Math.round(1e6 / fps(proj));
        const t = snapToFrame(from + (now - t0) * 1000, fps(proj));
        if (t >= last) { set({ playhead: Math.max(0, last), playing: false }); return; }
        set({ playhead: t });
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    },

    pause() {
      cancelAnimationFrame(raf);
      set({ playing: false });
    },

    togglePlay() {
      if (get().playing) get().pause();
      else get().play();
    },

    select(id) { set({ selection: id }); },

    splitAtPlayhead() {
      const { history, selection, playhead } = get();
      const p = history.present;
      const inside = (c: { start: Us; duration: Us }) => c.start < playhead && playhead < c.start + c.duration;
      const target =
        (selection && findClip(p, selection)?.clip) ||
        p.tracks.flatMap((t) => t.clips).find(inside);
      if (!target || !inside(target)) { get().showToast(T.needSelection); return; }
      const newClipId = newId();
      if (get().run({ type: 'splitClip', clipId: target.id, at: playhead, newClipId })) set({ selection: newClipId });
    },

    deleteSelected() {
      const { selection } = get();
      if (selection) get().run({ type: 'removeClip', clipId: selection });
    },

    zoom(factor) {
      set((s) => ({ pxPerSecond: Math.min(600, Math.max(12, s.pxPerSecond * factor)) }));
    },
  };

  async function makeThumbs(mediaId: Id, source: VideoSource) {
    try {
      const every = Math.max(seconds(1), Math.round(source.info.durationUs / 40));
      const list = await source.thumbnails({ everyUs: every, width: 96 });
      set((s) => ({ thumbs: { ...s.thumbs, [mediaId]: list.map((t) => ({ timeUs: t.timeUs, url: URL.createObjectURL(t.blob) })) } }));
    } catch {
      /* thumbnails are decoration: the timeline works without them */
    }
  }
});

export const selectProject = (s: StudioState): Project => s.history.present;
export const selectCanUndo = (s: StudioState) => canUndo(s.history);
export const selectCanRedo = (s: StudioState) => canRedo(s.history);
