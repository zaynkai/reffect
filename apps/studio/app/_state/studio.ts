import { create } from 'zustand';
import {
  canRedo, canUndo, commit, commitAll, containScale, createEffectInstance, createHistory, createProject, effectTargets, findClip, IDENTITY_TRANSFORM, migrateProject,
  planAudio, projectDuration, redo, seconds, snapToFrame, undo,
  type AudioClip, type Clip, type Command, type History, type Id, type Project, type TextClip, type Us, type VideoClip,
} from '@reffect/engine';
import { openVideoSource, type VideoSource } from '@reffect/engine/host';
import { displaySize } from '@reffect/engine/media';
import { computePeaks, decodeAudio, player } from '../_lib/audio';
import { DEFAULT_FONT } from '../_lib/fonts';
import { effects } from '../_lib/effects';
import { newId } from '../_lib/id';
import { getMedia, getProject, handleAccess, mediaKey, putMedia, readMediaMode, requestPersistence, saveProject, type Picked } from '../_lib/storage';
import { DEFAULT_PROJECT_NAME, T } from '../_lib/strings';

export type ClipPatch = Extract<Command, { type: 'updateClip' }>['patch'];

/** One row of the right-click menu. */
export type MenuItem =
  | { label: string; hint?: string; danger?: boolean; disabled?: boolean; swatch?: string; checked?: boolean; onSelect(): void }
  | 'separator';

/** What the timeline's magnet catches on, and how strongly. */
export interface SnapSettings {
  enabled: boolean;
  /** Edges of clips on every track (and the start of the timeline). */
  clips: boolean;
  playhead: boolean;
  /** Whole seconds. */
  grid: boolean;
  /** Pull distance in screen pixels. */
  strength: number;
}
export const DEFAULT_SNAP: SnapSettings = { enabled: true, clips: true, playhead: true, grid: false, strength: 8 };
const SNAP_KEY = 'reffect.studio.snap';
function readSnap(): SnapSettings {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(SNAP_KEY) : null;
    const v = raw ? (JSON.parse(raw) as Partial<SnapSettings>) : {};
    return {
      enabled: typeof v.enabled === 'boolean' ? v.enabled : DEFAULT_SNAP.enabled,
      clips: typeof v.clips === 'boolean' ? v.clips : DEFAULT_SNAP.clips,
      playhead: typeof v.playhead === 'boolean' ? v.playhead : DEFAULT_SNAP.playhead,
      grid: typeof v.grid === 'boolean' ? v.grid : DEFAULT_SNAP.grid,
      strength: typeof v.strength === 'number' && v.strength >= 2 && v.strength <= 30 ? v.strength : DEFAULT_SNAP.strength,
    };
  } catch { return DEFAULT_SNAP; }
}

/** The scale that makes a new video clip just fit the canvas: a clip's scale is relative to its own pixels (1 = actual size). */
function fitScaleFor(p: Project, media: { width: number | null; height: number | null }): number {
  return media.width && media.height ? containScale(p.settings.width, p.settings.height, media.width, media.height) : 1;
}

export const ZOOM_MIN = 12;
export const ZOOM_MAX = 2400;
export const ZOOM_DEFAULT = 80; // pixels per second at 100%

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
  /** Selected clips; two touching ones together unlock the shared-cut control. */
  selection: Id[];
  pxPerSecond: number;
  /** The media item being dragged from the Media panel, if any. */
  dragMediaId: Id | null;
  /** The name typed on the start screen; it becomes the project's name with the first import. */
  draftName: string;
  /** Start again from the top when playback reaches the end. */
  loop: boolean;
  /** Decoded sound, by media: the live player and the exporter both read it. */
  audio: Record<Id, AudioBuffer>;
  /** Loudness every 10 ms, by media, for drawing waveforms. */
  peaks: Record<Id, Float32Array>;
  /** The master volume, 0..1, and whether it is silenced. They only affect what you hear, never an export. */
  volume: number;
  muteAll: boolean;
  /** Deleting a clip pulls the clips after it back, so no gap is left. */
  ripple: boolean;
  snap: SnapSettings;
  /** Full preview: the media card and the timeline step aside. */
  focus: boolean;
  /** Copied or cut clips with every detail, as plain copies. `track` groups clips that sat on the same track. */
  clipboard: { track: Id; kind: Clip['kind']; clip: Clip }[] | null;
  menu: { x: number; y: number; items: MenuItem[] } | null;
  busy: boolean;
  playing: boolean;
  toast: string | null;
  /** The saved project being edited (null outside the editor) and how opening it went. */
  projectId: string | null;
  loadState: 'idle' | 'loading' | 'ready' | 'notfound';
  /** Media that could not be opened by itself: the browser wants permission again, or the file has to be located. */
  missing: Record<Id, 'permission' | 'missing'>;
  saveState: 'idle' | 'saving' | 'saved' | 'error';

  /** `handles[i]` is the picker's handle for `files[i]`, when there is one (lets the project link to the original). */
  importFiles(files: File[], handles?: (FileSystemFileHandle | undefined)[]): Promise<void>;
  openProject(id: string): Promise<void>;
  /** Saves and leaves the project: its media are closed. */
  closeProject(): Promise<void>;
  /** Leaves the project without saving it (it is being deleted). Returns its id. */
  discardProject(): string | null;
  flushSave(): Promise<void>;
  relinkMedia(mediaId: Id, picked: Picked): Promise<void>;
  /** Asks the browser again for the linked files it forgot permission for. Must run inside a click. */
  allowLinkedAccess(): Promise<void>;
  addMediaToTimeline(mediaId: Id): void;
  setDragMedia(id: Id | null): void;
  setDraftName(name: string): void;
  openMenu(x: number, y: number, items: MenuItem[]): void;
  closeMenu(): void;
  removeMedia(mediaId: Id): void;
  setZoom(pxPerSecond: number): void;
  /** Applies commands as one undo step. Returns false (and shows why) when the engine refuses. */
  run(cmds: Command | Command[]): boolean;
  undo(): void;
  redo(): void;
  seek(t: Us): void;
  stepFrames(n: number): void;
  /** Jump by whole seconds, forwards or back. */
  skip(secondsBy: number): void;
  toggleLoop(): void;
  setVolume(v: number): void;
  toggleMuteAll(): void;
  /** Moves a video clip's sound onto its own audio clip and silences the video. */
  extractAudio(clipId: Id): void;
  selectAll(): void;
  copy(): void;
  cut(): void;
  paste(): void;
  duplicate(): void;
  updateClip(clipId: Id, patch: ClipPatch): void;
  /** Puts an effect on the selected clip (video or text), with its default settings. Returns false, and says why, when it cannot. */
  addEffectToSelection(definitionId: string): boolean;
  addText(): void;
  play(): void;
  pause(): void;
  togglePlay(): void;
  select(id: Id | null, additive?: boolean): void;
  splitAtPlayhead(): void;
  /** `ripple` overrides the saved setting for this one deletion. */
  deleteSelected(ripple?: boolean): void;
  toggleRipple(): void;
  setSnap(patch: Partial<SnapSettings>): void;
  toggleFocus(): void;
  zoom(factor: number): void;
  showToast(message: string): void;
}

const RIPPLE_KEY = 'reffect.studio.ripple';
function readRipple(): boolean {
  try { return typeof window !== 'undefined' && localStorage.getItem(RIPPLE_KEY) === '1'; } catch { return false; }
}

const fps = (p: Project) => p.settings.fps;
const clampTime = (p: Project, t: Us) => Math.min(Math.max(0, t), Math.max(0, projectDuration(p) - Math.round(1e6 / fps(p))));

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let raf = 0;

export const useStudio = create<StudioState>((set, get) => {
  const startAudio = () => {
    const s = get();
    player.start(planAudio(s.history.present), s.audio, s.playhead);
  };

  // ---- saving and opening projects (see _lib/storage.ts)
  let session = 0; // bumped on every open and close, so a slow load that is no longer wanted can tell
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let createdAt = Date.now();
  let posterBlob: Blob | null = null;

  const scheduleSave = () => {
    if (!get().projectId || get().loadState !== 'ready') return;
    set({ saveState: 'saving' });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void saveNow(), 800);
  };

  /** Takes what it saves right now (before the first await), so it is safe to close the project straight after calling it. */
  async function saveNow() {
    clearTimeout(saveTimer);
    const s = get();
    const id = s.projectId;
    if (!id || s.loadState !== 'ready') return;
    const p = s.history.present;
    const poster = posterBlob;
    const created = createdAt;
    try {
      await saveProject({ id, name: p.name, createdAt: created, updatedAt: Date.now(), durationUs: projectDuration(p), poster, project: p });
      if (get().projectId === id) set({ saveState: 'saved' });
    } catch {
      if (get().projectId === id) set({ saveState: 'error' });
    }
  }

  /** The projects page shows the first video frame: made once, from the first video that opens. */
  async function ensurePoster(source: VideoSource, mine: number) {
    if (posterBlob) return;
    try {
      const list = await source.thumbnails({ everyUs: source.info.durationUs + 1, width: 360 });
      if (mine === session && !posterBlob && list[0]) { posterBlob = list[0].blob; scheduleSave(); }
    } catch { /* a missing picture is only decoration */ }
  }

  /** Closes everything opened for the current project (not the project itself). */
  function clearMedia() {
    const s = get();
    if (s.playing) s.pause();
    for (const src of Object.values(s.sources)) src.dispose();
    for (const list of Object.values(s.thumbs)) for (const t of list) URL.revokeObjectURL(t.url);
    set({ sources: {}, thumbs: {}, audio: {}, peaks: {}, missing: {}, playhead: 0, selection: [], menu: null, focus: false });
  }

  /** Opens a file for a media item the project already has, and keeps it. */
  async function attach(mediaId: Id, file: File, mine = session) {
    const m = get().history.present.media[mediaId];
    if (!m) return;
    let source: VideoSource | null = null;
    if (m.kind !== 'audio') {
      const opened = await openVideoSource(await file.arrayBuffer(), { prefetch: 12, cacheSize: 28 });
      if (!opened.ok) throw new Error(opened.error.message);
      source = opened.value;
    }
    const decoded = await decodeAudio(file);
    if (mine !== session) { source?.dispose(); return; }
    const buffer = decoded.buffer;
    set((s) => {
      const { [mediaId]: _gone, ...missing } = s.missing;
      return {
        missing,
        sources: source ? { ...s.sources, [mediaId]: source } : s.sources,
        audio: buffer ? { ...s.audio, [mediaId]: buffer } : s.audio,
        peaks: buffer ? { ...s.peaks, [mediaId]: computePeaks(buffer) } : s.peaks,
      };
    });
    if (source) { void makeThumbs(mediaId, source); void ensurePoster(source, mine); }
  }

  /** Brings one media file of a saved project back from storage, or records why it could not be. */
  async function revive(projectId: string, mediaId: Id, mine: number) {
    const mark = (why: 'permission' | 'missing') => { if (mine === session) set((s) => ({ missing: { ...s.missing, [mediaId]: why } })); };
    try {
      const rec = await getMedia(projectId, mediaId);
      if (!rec) return mark('missing');
      let file: File;
      if (rec.mode === 'copy' && rec.blob) {
        file = new File([rec.blob], rec.name, { type: rec.type });
      } else if (rec.mode === 'link' && rec.handle) {
        if (!(await handleAccess(rec.handle, false))) return mark('permission');
        file = await rec.handle.getFile();
      } else {
        return mark('missing');
      }
      await attach(mediaId, file, mine);
    } catch {
      mark('missing');
    }
  }

  /** Keeps a copy of the file in the browser, or a link to the original when that is the choice and the browser allows it. */
  async function persistMedia(projectId: string, mediaId: Id, file: File, handle?: FileSystemFileHandle) {
    const base = { key: mediaKey(projectId, mediaId), projectId, mediaId, name: file.name, size: file.size, type: file.type };
    try {
      void requestPersistence();
      if (handle && readMediaMode() === 'link') {
        try { await putMedia({ ...base, mode: 'link', handle }); return; } catch { /* a handle cannot be stored here: keep a copy instead */ }
      }
      await putMedia({ ...base, mode: 'copy', blob: file });
    } catch {
      get().showToast(T.mediaNotKept); // usually: the browser's storage is full
    }
  }

  const apply = (history: History) => {
    const { selection, playhead } = get();
    const p = history.present;
    set({
      history,
      selection: selection.filter((id) => findClip(p, id)),
      playhead: clampTime(p, playhead),
    });
    if (get().playing) startAudio(); // an edit made while playing changes what is heard from the next instant
    scheduleSave();
  };

  /** Puts copies of the clips down so the earliest starts at `at`, keeping their spacing, tracks and every detail. */
  const pasteClips = (items: { track: Id; kind: Clip['kind']; clip: Clip }[], at: Us) => {
    const base = Math.min(...items.map((x) => x.clip.start));
    const working = get().history.present.tracks.map((t) => ({ id: t.id, kind: t.kind, clips: [...t.clips] }));
    const cmds: Command[] = [];
    const created: Id[] = [];
    const overlaps = (clips: { start: Us; duration: Us }[], s: Us, d: Us) => clips.some((c) => s < c.start + c.duration && s + d > c.start);

    const groups = new Map<Id, typeof items>();
    for (const it of items) groups.set(it.track, [...(groups.get(it.track) ?? []), it]);
    for (const group of groups.values()) {
      const kind = group[0]!.kind;
      const copies = group.map((g) => ({ ...structuredClone(g.clip), id: newId(), start: at + g.clip.start - base }) as Clip);
      // The first track of this kind with room for all of them, otherwise a new one on top.
      let target = working.find((t) => t.kind === kind && copies.every((c) => !overlaps(t.clips, c.start, c.duration)));
      if (!target) {
        target = { id: newId(), kind, clips: [] };
        working.push(target);
        cmds.push({ type: 'addTrack', trackId: target.id, kind });
      }
      for (const clip of copies) {
        cmds.push({ type: 'addClip', trackId: target.id, clip });
        target.clips.push(clip);
        created.push(clip.id);
      }
    }
    if (get().run(cmds)) set({ selection: created });
  };

  return {
    history: createHistory(createProject({ id: newId(), name: DEFAULT_PROJECT_NAME })),
    sources: {},
    thumbs: {},
    playhead: 0,
    selection: [],
    pxPerSecond: ZOOM_DEFAULT,
    dragMediaId: null,
    draftName: '',
    loop: false,
    audio: {},
    peaks: {},
    volume: 1,
    muteAll: false,
    ripple: readRipple(),
    snap: readSnap(),
    projectId: null,
    loadState: 'idle',
    missing: {},
    saveState: 'idle',
    focus: false,
    clipboard: null,
    menu: null,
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

    async importFiles(files, handles) {
      set({ busy: true });
      try {
        for (const [index, file] of files.entries()) {
          const audioOnly = file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i.test(file.name);
          const mediaId = newId();
          let source: VideoSource | null = null;
          let media: Project['media'][string];
          let decoded: Awaited<ReturnType<typeof decodeAudio>>;

          if (audioOnly) {
            decoded = await decodeAudio(file);
            if (!decoded.buffer) { get().showToast(`${file.name}: ${decoded.reason === 'too-large' ? T.audioTooLarge : T.audioUnreadable}`); continue; }
            media = { id: mediaId, kind: 'audio', name: file.name, durationUs: Math.round(decoded.buffer.duration * 1e6), width: null, height: null, hasAudio: true };
          } else {
            const opened = await openVideoSource(await file.arrayBuffer(), { prefetch: 12, cacheSize: 28 });
            if (!opened.ok) { get().showToast(`${file.name}: ${opened.error.message}`); continue; }
            source = opened.value;
            const shown = displaySize(source.info);
            decoded = await decodeAudio(file); // null when the video has no sound
            if (decoded.reason === 'too-large') get().showToast(`${file.name}: ${T.audioTooLarge}`);
            media = { id: mediaId, kind: 'video', name: file.name, durationUs: source.info.durationUs, width: shown.width, height: shown.height, hasAudio: !!decoded.buffer };
          }

          const firstMedia = Object.keys(get().history.present.media).length === 0;
          const name = get().draftName.trim();
          const cmds: Command[] = [...(firstMedia && name ? [{ type: 'renameProject', name } as const] : []), { type: 'addMedia', media }];
          if (!get().run(cmds)) { source?.dispose(); continue; }
          const buffer = decoded.buffer;
          set((s) => ({
            sources: source ? { ...s.sources, [mediaId]: source } : s.sources,
            audio: buffer ? { ...s.audio, [mediaId]: buffer } : s.audio,
            peaks: buffer ? { ...s.peaks, [mediaId]: computePeaks(buffer) } : s.peaks,
          }));
          if (source) { void makeThumbs(mediaId, source); void ensurePoster(source, session); }
          const pid = get().projectId;
          if (pid) await persistMedia(pid, mediaId, file, handles?.[index]);
        }
      } finally {
        set({ busy: false });
      }
    },

    addMediaToTimeline(mediaId) {
      const { history, sources } = get();
      const p = history.present;
      const media = p.media[mediaId];
      const source = sources[mediaId];
      if (!media || (media.kind !== 'audio' && !source)) return;
      const kind = media.kind === 'audio' ? 'audio' : 'video';
      const track = p.tracks.find((t) => t.kind === kind);
      const trackId = track?.id ?? newId();
      const d = media.kind === 'audio' ? (media.durationUs ?? 0) : source!.info.durationUs;
      const clips = track?.clips ?? [];
      const start = Math.max(0, ...clips.map((c) => c.start + c.duration)); // always next to what is already there
      const clip: VideoClip | AudioClip = kind === 'audio'
        ? { id: newId(), kind: 'audio', mediaId, start, duration: d, sourceStart: 0, speed: 1, volume: 1 }
        : { id: newId(), kind: 'video', mediaId, start, duration: d, sourceStart: 0, speed: 1, volume: 1, transform: { ...IDENTITY_TRANSFORM, scale: fitScaleFor(get().history.present, media) } };
      const cmds: Command[] = [...(track ? [] : [{ type: 'addTrack', trackId, kind } as const]), { type: 'addClip', trackId, clip }];
      if (get().run(cmds)) set({ selection: [clip.id], playhead: start });
    },

    undo() { apply(undo(get().history)); },
    redo() { apply(redo(get().history)); },

    seek(t) {
      if (get().playing) get().pause(); // scrubbing or stepping takes over from playback
      const p = get().history.present;
      set({ playhead: clampTime(p, snapToFrame(t, fps(p))) });
    },

    skip(secondsBy) {
      const wasPlaying = get().playing;
      get().seek(get().playhead + Math.round(secondsBy * 1e6));
      if (wasPlaying) get().play(); // skipping must not stop playback
    },

    setVolume(v) {
      const volume = Math.min(1, Math.max(0, v));
      set({ volume, muteAll: volume === 0 ? get().muteAll : false }); // moving the slider un-mutes
      player.setLevel(volume, get().muteAll);
    },

    toggleMuteAll() {
      const muteAll = !get().muteAll;
      set({ muteAll });
      player.setLevel(get().volume, muteAll);
    },

    extractAudio(clipId) {
      const p = get().history.present;
      const loc = findClip(p, clipId);
      const clip = loc?.clip;
      if (!clip || clip.kind !== 'video' || !p.media[clip.mediaId]?.hasAudio) return;
      const fits = (clips: Clip[]) => clips.every((c) => clip.start >= c.start + c.duration || clip.start + clip.duration <= c.start);
      const track = p.tracks.find((t) => t.kind === 'audio' && fits(t.clips));
      const trackId = track?.id ?? newId();
      const audioClip: AudioClip = {
        id: newId(), kind: 'audio', mediaId: clip.mediaId, start: clip.start, duration: clip.duration,
        sourceStart: clip.sourceStart, speed: clip.speed, volume: clip.volume,
        ...(clip.fadeIn ? { fadeIn: clip.fadeIn } : {}), ...(clip.fadeOut ? { fadeOut: clip.fadeOut } : {}),
      };
      const cmds: Command[] = [
        ...(track ? [] : [{ type: 'addTrack', trackId, kind: 'audio' } as const]),
        { type: 'addClip', trackId, clip: audioClip },
        { type: 'updateClip', clipId, patch: { muted: true } },
      ];
      if (get().run(cmds)) set({ selection: [audioClip.id] });
    },

    toggleLoop() { set((s) => ({ loop: !s.loop })); },

    selectAll() {
      set({ selection: get().history.present.tracks.flatMap((t) => t.clips.map((c) => c.id)) });
    },

    copy() {
      const { selection, history } = get();
      const picked = selection.flatMap((id) => {
        const loc = findClip(history.present, id);
        return loc ? [{ track: loc.track.id, kind: loc.track.kind, clip: structuredClone(loc.clip) }] : [];
      });
      if (picked.length) set({ clipboard: picked });
    },

    cut() {
      if (!get().selection.length) return;
      get().copy();
      get().deleteSelected();
    },

    paste() {
      const { clipboard, playhead } = get();
      if (clipboard) pasteClips(clipboard, playhead);
    },

    duplicate() {
      // Straight after the selection, on the same tracks; the clipboard is left alone.
      const { selection, history } = get();
      const picked = selection.flatMap((id) => {
        const loc = findClip(history.present, id);
        return loc ? [{ track: loc.track.id, kind: loc.track.kind, clip: structuredClone(loc.clip) }] : [];
      });
      if (!picked.length) return;
      pasteClips(picked, Math.max(...picked.map((x) => x.clip.start + x.clip.duration)));
    },

    updateClip(clipId, patch) { get().run({ type: 'updateClip', clipId, patch }); },

    addEffectToSelection(definitionId) {
      const { selection, showToast } = get();
      const loc = selection.length === 1 ? findClip(get().history.present, selection[0]!) : null;
      if (!loc) { showToast(T.effectsPickClip); return false; }
      const def = effects.get(definitionId);
      if (!def || (loc.clip.kind !== 'video' && loc.clip.kind !== 'text') || !effectTargets(def).includes(loc.clip.kind)) { showToast(T.effectsNotForClip); return false; }
      return get().run({ type: 'addEffect', clipId: loc.clip.id, effect: createEffectInstance(def, newId()) });
    },

    addText() {
      const { history, playhead } = get();
      const p = history.present;
      const track = p.tracks.find((t) => t.kind === 'text');
      const trackId = track?.id ?? newId();
      const d = seconds(3);
      let start = playhead;
      for (const c of [...(track?.clips ?? [])].sort((a, b) => a.start - b.start)) {
        if (start < c.start + c.duration && start + d > c.start) start = c.start + c.duration; // never on top of another text
      }
      const clip: TextClip = {
        id: newId(), kind: 'text', start, duration: d, text: T.textDefault,
        style: { fontFamily: DEFAULT_FONT, size: 0.06, weight: 700, color: '#FFFFFF', align: 'center', background: null },
        transform: IDENTITY_TRANSFORM,
      };
      const cmds: Command[] = [...(track ? [] : [{ type: 'addTrack', trackId, kind: 'text' } as const]), { type: 'addClip', trackId, clip }];
      if (get().run(cmds)) set({ selection: [clip.id] });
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
      startAudio(); // the wall clock drives the picture; the sound is scheduled from the same instant
      const tick = (now: number) => {
        if (!get().playing) return;
        const proj = get().history.present;
        const last = projectDuration(proj) - Math.round(1e6 / fps(proj));
        const t = snapToFrame(from + (now - t0) * 1000, fps(proj));
        if (t >= last) {
          if (get().loop) { set({ playhead: 0, playing: false }); get().play(); return; } // Repeat: straight back to the start
          player.stop();
          set({ playhead: Math.max(0, last), playing: false });
          return;
        }
        set({ playhead: t });
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    },

    pause() {
      cancelAnimationFrame(raf);
      player.stop();
      set({ playing: false });
    },

    togglePlay() {
      if (get().playing) get().pause();
      else get().play();
    },

    select(id, additive = false) {
      if (id === null) set({ selection: [] });
      else if (additive) set((s) => ({ selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id] }));
      else set({ selection: [id] });
    },

    splitAtPlayhead() {
      const { history, selection, playhead } = get();
      const p = history.present;
      const inside = (c: { start: Us; duration: Us }) => c.start < playhead && playhead < c.start + c.duration;
      const picked = selection.map((id) => findClip(p, id)?.clip).filter((c): c is NonNullable<typeof c> => !!c);
      // Selected clips under the playhead; with nothing selected, whatever clip is under it.
      const targets = picked.length ? picked.filter(inside) : p.tracks.flatMap((t) => t.clips).filter(inside).slice(0, 1);
      if (!targets.length) { get().showToast(T.needSelection); return; }
      const cuts = targets.map((c) => ({ clipId: c.id, newClipId: newId() }));
      if (get().run(cuts.map((c) => ({ type: 'splitClip', clipId: c.clipId, at: playhead, newClipId: c.newClipId }) as const))) {
        set({ selection: cuts.map((c) => c.newClipId) });
      }
    },

    deleteSelected(rippleOverride) {
      const { selection, history } = get();
      if (!selection.length) return;
      const p = history.present;
      const cmds: Command[] = selection.map((clipId) => ({ type: 'removeClip', clipId }) as const);
      if (rippleOverride ?? get().ripple) {
        // Each track closes its own gaps: a clip moves back by the length of everything removed before it.
        for (const track of p.tracks) {
          const gone = track.clips.filter((c) => selection.includes(c.id));
          if (!gone.length) continue;
          const kept = track.clips.filter((c) => !selection.includes(c.id)).sort((a, b) => a.start - b.start);
          for (const c of kept) {
            const shift = gone.filter((g) => g.start < c.start).reduce((sum, g) => sum + g.duration, 0);
            if (shift > 0) cmds.push({ type: 'moveClip', clipId: c.id, start: c.start - shift });
          }
        }
      }
      get().run(cmds);
    },

    toggleRipple() {
      const next = !get().ripple;
      set({ ripple: next });
      try { localStorage.setItem(RIPPLE_KEY, next ? '1' : '0'); } catch { /* the choice still holds for this visit */ }
    },

    setSnap(patch) {
      const next = { ...get().snap, ...patch };
      set({ snap: next });
      try { localStorage.setItem(SNAP_KEY, JSON.stringify(next)); } catch { /* the choice still holds for this visit */ }
    },

    async openProject(id) {
      const mine = ++session;
      clearTimeout(saveTimer);
      clearMedia();
      set({ loadState: 'loading', projectId: null, saveState: 'idle' });
      const rec = await getProject(id).catch(() => undefined);
      if (mine !== session) return;
      const migrated = rec ? migrateProject(rec.project) : null;
      if (!rec || !migrated?.ok) {
        set({ loadState: 'notfound' });
        if (migrated && !migrated.ok) get().showToast(migrated.error.message);
        return;
      }
      createdAt = rec.createdAt;
      posterBlob = rec.poster;
      set({ history: createHistory(migrated.value), projectId: id, loadState: 'ready', saveState: 'saved', draftName: '' });
      for (const m of Object.values(migrated.value.media)) {
        if (mine !== session) return;
        await revive(id, m.id, mine);
      }
    },

    async closeProject() {
      const saving = saveNow();
      session++;
      clearMedia();
      set({ projectId: null, loadState: 'idle' });
      await saving;
    },

    discardProject() {
      const id = get().projectId;
      session++;
      clearTimeout(saveTimer);
      clearMedia();
      set({ projectId: null, loadState: 'idle' });
      return id;
    },

    flushSave() { return saveNow(); },

    async relinkMedia(mediaId, { file, handle }) {
      const pid = get().projectId;
      if (!pid) return;
      try {
        await attach(mediaId, file);
        await persistMedia(pid, mediaId, file, handle);
      } catch (e) {
        get().showToast(`${file.name}: ${e instanceof Error ? e.message : T.audioUnreadable}`);
      }
    },

    async allowLinkedAccess() {
      const pid = get().projectId;
      if (!pid) return;
      for (const [mediaId, why] of Object.entries(get().missing)) {
        if (why !== 'permission') continue;
        const rec = await getMedia(pid, mediaId);
        if (!rec?.handle || !(await handleAccess(rec.handle, true))) continue;
        try { await attach(mediaId, await rec.handle.getFile()); } catch { /* stays in the list */ }
      }
    },

    toggleFocus() { set((s) => ({ focus: !s.focus })); },

    setDragMedia(id) { set({ dragMediaId: id }); },
    setDraftName(name) { set({ draftName: name }); },
    openMenu(x, y, items) { set({ menu: { x, y, items } }); },
    closeMenu() { set({ menu: null }); },

    removeMedia(mediaId) {
      if (!get().run({ type: 'removeMedia', mediaId })) return; // refused while a clip still uses it; the toast says so
      get().sources[mediaId]?.dispose();
      get().thumbs[mediaId]?.forEach((t) => URL.revokeObjectURL(t.url));
      set((s) => {
        const { [mediaId]: _a, ...audio } = s.audio;
        const { [mediaId]: _p, ...peaks } = s.peaks;
        return { audio, peaks };
      });
      set((s) => {
        const { [mediaId]: _s, ...sources } = s.sources;
        const { [mediaId]: _t, ...thumbs } = s.thumbs;
        return { sources, thumbs };
      });
    },
    setZoom(pxPerSecond) { set({ pxPerSecond: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pxPerSecond)) }); },

    zoom(factor) {
      set((s) => ({ pxPerSecond: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s.pxPerSecond * factor)) }));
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
