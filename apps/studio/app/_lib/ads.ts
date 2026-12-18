/**
 * Where an ad can appear while a video exports. There is no ad provider yet, so nothing is shown. When there is one,
 * register it with registerExportAdProvider and the export card shows what it returns, with a "why am I seeing this"
 * explanation from `reason`. The card never waits for it: an ad that is slow or fails (offline, say) is simply absent.
 */
export interface ExportAd {
  id: string;
  title: string;
  body?: string;
  imageUrl?: string;
  /** Opened in a new tab, marked sponsored. */
  href?: string;
  advertiser?: string;
  /** Why this ad is shown here; the card shows it in a tooltip. */
  reason: string;
}

export interface ExportAdContext {
  locale: string;
  /** How long the video is. */
  durationUs: number;
}

export type ExportAdProvider = (context: ExportAdContext) => Promise<ExportAd | null>;

let provider: ExportAdProvider | null = null;

export function registerExportAdProvider(next: ExportAdProvider | null): void {
  provider = next;
}

const TIMEOUT_MS = 3000;

export async function loadExportAd(context: ExportAdContext): Promise<ExportAd | null> {
  if (!provider) return null;
  try {
    return await Promise.race([provider(context), new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))]);
  } catch {
    return null;
  }
}
