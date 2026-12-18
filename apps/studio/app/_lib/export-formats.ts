import { T } from './strings';

/**
 * What a video can be exported as. The export card lists these; to add a type later, add it here and teach
 * exportProject (in export.ts) to write it. MP4 is the only one so far.
 */
export type ExportFormatId = 'mp4';

export interface ExportFormat {
  id: ExportFormatId;
  /** Shown on the button. */
  label: string;
  ext: string;
  mime: string;
  description(): string;
}

export const EXPORT_FORMATS: readonly ExportFormat[] = [
  { id: 'mp4', label: 'MP4', ext: '.mp4', mime: 'video/mp4', description: () => T.exportFormatMp4 },
];

export const formatById = (id: ExportFormatId): ExportFormat => EXPORT_FORMATS.find((f) => f.id === id) ?? EXPORT_FORMATS[0]!;

/** A file name that every system accepts: no path characters, no extension, never empty. */
export const safeFileName = (name: string, fallback = 'reffect'): string =>
  name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || fallback;

type SavePicker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;

/** The browser can ask where to save (Chromium on https); others save to their downloads folder. */
export const canPickLocation = (): boolean => typeof window !== 'undefined' && typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';

/** Asks where to save. Must be called from a click. Null when the person cancels. */
export async function pickSaveLocation(suggestedName: string, format: ExportFormat): Promise<FileSystemFileHandle | null> {
  const show = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!show) return null;
  try {
    return await show({ suggestedName: `${suggestedName}${format.ext}`, types: [{ description: `${format.label} video`, accept: { [format.mime]: [format.ext] } }] });
  } catch {
    return null; // cancelled
  }
}
