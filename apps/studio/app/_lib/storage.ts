// Projects and their media, kept in this browser (IndexedDB: it works in every browser and in insecure contexts too).
// Nothing is sent anywhere. Cloud save comes later, behind sign-in.
import { createProject, type Project } from '@reffect/engine';
import { DEFAULT_PROJECT_NAME } from './strings';
import { newId } from './id';

const DB_NAME = 'reffect-studio';
const DB_VERSION = 1;

export interface ProjectRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  durationUs: number;
  /** A small picture of the first video frame, for the projects page. */
  poster: Blob | null;
  project: Project;
}

/** How a media file is kept: a copy inside the browser, or a link to the original file (Chromium only). */
export type MediaMode = 'copy' | 'link';

export interface MediaRecord {
  /** `${projectId}:${mediaId}` */
  key: string;
  projectId: string;
  mediaId: string;
  mode: MediaMode;
  name: string;
  size: number;
  type: string;
  blob?: Blob;
  handle?: FileSystemFileHandle;
}

let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('media')) d.createObjectStore('media', { keyPath: 'key' }).createIndex('projectId', 'projectId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error ?? new Error('IndexedDB could not be opened')); };
    req.onblocked = () => { opening = null; reject(new Error('IndexedDB is blocked by another tab')); };
  });
  return opening;
}

/** Runs one transaction and resolves when it has committed (not just when the request succeeded). */
async function tx<T>(stores: string[], mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | Promise<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise<T | undefined>((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let result: T | undefined;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('transaction aborted'));
    const r = work(t);
    if (r && 'onsuccess' in r) r.onsuccess = () => { result = r.result; };
  });
}

// ---- projects

export async function listProjects(): Promise<ProjectRecord[]> {
  const all = (await tx<ProjectRecord[]>(['projects'], 'readonly', (t) => t.objectStore('projects').getAll())) ?? [];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getProject = (id: string) => tx<ProjectRecord>(['projects'], 'readonly', (t) => t.objectStore('projects').get(id));

export async function saveProject(rec: ProjectRecord): Promise<void> {
  await tx(['projects'], 'readwrite', (t) => t.objectStore('projects').put(rec));
}

/** A new empty project, saved, so that it shows on the projects page even before the first edit. */
export async function createBlankProject(): Promise<string> {
  const id = newId();
  const now = Date.now();
  await saveProject({ id, name: DEFAULT_PROJECT_NAME, createdAt: now, updatedAt: now, durationUs: 0, poster: null, project: createProject({ id, name: DEFAULT_PROJECT_NAME }) });
  return id;
}

export async function renameProjectRecord(id: string, name: string): Promise<void> {
  const rec = await getProject(id);
  if (!rec) return;
  await saveProject({ ...rec, name, updatedAt: Date.now(), project: { ...rec.project, name } });
}

/** Removes a project and every media file kept for it. */
export async function deleteProject(id: string): Promise<void> {
  await tx(['projects', 'media'], 'readwrite', (t) => {
    t.objectStore('projects').delete(id);
    const media = t.objectStore('media');
    const cursor = media.index('projectId').openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (c) { media.delete(c.primaryKey); c.continue(); }
    };
  });
}

/** A copy of a project under a new id, with its media. Copies of media take space; links are only copied as links. */
export async function duplicateProject(id: string, copyName: (name: string) => string): Promise<string | null> {
  const rec = await getProject(id);
  if (!rec) return null;
  const nid = newId();
  const now = Date.now();
  const name = copyName(rec.name);
  const media = await listMedia(id);
  await saveProject({ ...rec, id: nid, name, createdAt: now, updatedAt: now, project: { ...rec.project, id: nid, name } });
  for (const m of media) await putMedia({ ...m, key: mediaKey(nid, m.mediaId), projectId: nid });
  return nid;
}

// ---- media

export const mediaKey = (projectId: string, mediaId: string) => `${projectId}:${mediaId}`;

export const getMedia = (projectId: string, mediaId: string) => tx<MediaRecord>(['media'], 'readonly', (t) => t.objectStore('media').get(mediaKey(projectId, mediaId)));

export async function listMedia(projectId: string): Promise<MediaRecord[]> {
  return (await tx<MediaRecord[]>(['media'], 'readonly', (t) => t.objectStore('media').index('projectId').getAll(IDBKeyRange.only(projectId)))) ?? [];
}

export async function putMedia(rec: MediaRecord): Promise<void> {
  await tx(['media'], 'readwrite', (t) => t.objectStore('media').put(rec));
}

export async function deleteMedia(projectId: string, mediaId: string): Promise<void> {
  await tx(['media'], 'readwrite', (t) => t.objectStore('media').delete(mediaKey(projectId, mediaId)));
}

// ---- how media is kept

const PREF_KEY = 'reffect.studio.media-storage';

/** Linking to the original files needs the File System Access API (Chromium, secure contexts). */
export const canLinkMedia = (): boolean => typeof window !== 'undefined' && typeof (window as { showOpenFilePicker?: unknown }).showOpenFilePicker === 'function';

export function readMediaMode(): MediaMode {
  try { return canLinkMedia() && localStorage.getItem(PREF_KEY) === 'link' ? 'link' : 'copy'; } catch { return 'copy'; }
}
export function writeMediaMode(mode: MediaMode): void {
  try { localStorage.setItem(PREF_KEY, mode); } catch { /* the choice still holds for this visit */ }
}

/** Asks the browser not to evict this site's data when space runs low. Best effort. */
export async function requestPersistence(): Promise<void> {
  try { await navigator.storage?.persist?.(); } catch { /* not available */ }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e?.usage !== undefined && e.quota ? { usage: e.usage, quota: e.quota } : null;
  } catch { return null; }
}

// ---- picking files (a handle lets a project link to the original instead of copying it)

export interface Picked { file: File; handle?: FileSystemFileHandle }

type Picker = (o?: { multiple?: boolean; types?: { description?: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>;

/** The browser's own file picker, returning handles where the browser gives them. Resolves to [] when cancelled. */
export async function pickMedia(multiple: boolean): Promise<Picked[]> {
  const show = (window as { showOpenFilePicker?: Picker }).showOpenFilePicker;
  if (show) {
    try {
      const handles = await show({ multiple, types: [{ description: 'Video and audio', accept: { 'video/*': ['.mp4', '.mov', '.m4v'], 'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'] } }] });
      return Promise.all(handles.map(async (handle) => ({ file: await handle.getFile(), handle })));
    } catch {
      return []; // cancelled
    }
  }
  return new Promise<Picked[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = 'video/*,audio/*,.mp4,.mov,.m4v,.mp3,.wav,.m4a,.aac,.ogg,.flac';
    input.onchange = () => resolve([...(input.files ?? [])].map((file) => ({ file })));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

type PermissionHandle = FileSystemFileHandle & { queryPermission?(d: { mode: 'read' }): Promise<PermissionState>; requestPermission?(d: { mode: 'read' }): Promise<PermissionState> };

/** Whether a linked file can be read now. Asking (`ask`) must happen inside a click. */
export async function handleAccess(handle: FileSystemFileHandle, ask: boolean): Promise<boolean> {
  const h = handle as PermissionHandle;
  try {
    if ((await h.queryPermission?.({ mode: 'read' })) === 'granted') return true;
    return ask && (await h.requestPermission?.({ mode: 'read' })) === 'granted';
  } catch { return false; }
}
