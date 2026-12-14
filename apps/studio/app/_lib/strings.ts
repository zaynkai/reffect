// All studio text. Add a language: add it to LOCALES, then give it a dictionary below
// (the type checker fails until every key exists). Call sites read T.key and never care which language is active.
import { useSyncExternalStore } from 'react';

export type Locale = 'en' | 'ar';

/** Stored in the project as is; shown through T.untitled so it follows the language. */
export const DEFAULT_PROJECT_NAME = 'Untitled Project';

/** Each language is named in its own language, like on the site. */
export const LOCALES: Record<Locale, { label: string; dir: 'ltr' | 'rtl' }> = {
  en: { label: 'English', dir: 'ltr' },
  ar: { label: 'العربية', dir: 'rtl' },
};

const en = {
  untitled: 'Untitled Project',
  focusPreview: 'Full preview (F)',
  exitFocus: 'Exit full preview (Esc)',
  ripple: 'Close the gap when deleting',
  rippleHint: 'Shift+Delete does the opposite',
  chromaTitle: 'Remove background',
  fieldKeyColor: 'Key color',
  fieldSimilarity: 'Similarity',
  fieldSmoothness: 'Smoothness',
  pickColor: 'Pick from screen',
  settings: 'Settings',
  language: 'Language',
  kindVideo: 'Video',
  kindImage: 'Image',
  kindAudio: 'Audio',
  kindText: 'Text',
  kindEffect: 'Effects',
  renameTrack: 'Rename track',
  deleteTrack: 'Delete track',
  moveUp: 'Move to the track above',
  moveDown: 'Move to the track below',
  selectAll: 'Select all',
  copy: 'Copy',
  cut: 'Cut',
  paste: 'Paste',
  duplicate: 'Duplicate',
  navNodes: 'Nodes',
  nodesPick: 'Select a clip to see its nodes.',
  nodesOne: 'Select a single clip to edit its nodes.',
  nodeSource: 'Source',
  nodeClip: 'Clip',
  nodeText: 'Text',
  nodeEffect: 'Effect',
  nodeOutput: 'Output',
  nodeLinked: 'Linked: overlaps this clip',
  fieldX: 'Position X',
  fieldY: 'Position Y',
  fieldScale: 'Size',
  fieldRotation: 'Rotation',
  fieldOpacity: 'Opacity',
  fieldSpeed: 'Speed',
  fieldVolume: 'Volume',
  fieldContent: 'Content',
  fieldTextSize: 'Text size',
  fieldColor: 'Color',
  fieldEffect: 'Effect',
  fieldIntensity: 'Intensity',
  fieldDuration: 'Length',
  fieldSize: 'Size',
  addText: 'Add text',
  addTextHint: 'Adds a text clip at the playhead.',
  textDefault: 'Your text',
  repeat: 'Repeat',
  back10: 'Back 10 seconds',
  forward10: 'Forward 10 seconds',
  dropToAdd: 'Drop to add to the timeline',
  addMedia: 'Add media',
  navText: 'Text',
  navEffects: 'Effects',
  comingSoon: 'Coming soon',
  comingSoonHint: 'This panel is on its way.',
  exportSoon: 'Export arrives with the export step',
  switchLanguage: 'Change language',
  projectName: 'Project name',
  splitHere: 'Split here',
  removeMedia: 'Remove from project',
  import: 'Import',
  export: 'Export',
  media: 'Media',
  preview: 'Preview',
  timeline: 'Timeline',
  play: 'Play',
  pause: 'Pause',
  emptyTitle: 'Import a video to start',
  emptyHint: 'Drop a file here, or choose one. It never leaves your device.',
  undo: 'Undo',
  redo: 'Redo',
  split: 'Split at playhead',
  delete: 'Delete clip',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  addToTimeline: 'Add to timeline',
  needSelection: 'Place the playhead inside a clip to split it.',
  importing: 'Importing\u2026',
  newProject: 'Start a new project',
  newProjectHint: 'Import a video to begin. It stays on your device.',
  chooseVideo: 'Import a video',
  dropHint: 'or drop a file here',
  formats: 'MP4, MOV or M4V',
  timelineGuide: 'Drag a video from Media to here, or click it to add',
  previewEmpty: 'Add a clip to the timeline to preview it',
  goToTime: 'Go to time (m:ss:cc)',
  resizeMedia: 'Resize the media panel',
  resizeTimeline: 'Resize the timeline',
  moveCut: 'Move the cut between both clips',
  help: 'Help',
  zoom: 'Timeline zoom',
  fit: 'Fit to window',
  zoomHint: 'Hold Ctrl and scroll over the timeline to zoom',
} as const;

export type Strings = { [K in keyof typeof en]: string };

const ar: Strings = {
  untitled: 'مشروع بلا عنوان',
  focusPreview: 'معاينة كاملة (F)',
  exitFocus: 'الخروج من المعاينة الكاملة (Esc)',
  ripple: 'سدّ الفراغ عند الحذف',
  rippleHint: 'Shift+Delete يفعل العكس',
  chromaTitle: 'إزالة الخلفية',
  fieldKeyColor: 'لون الخلفية',
  fieldSimilarity: 'التشابه',
  fieldSmoothness: 'نعومة الحواف',
  pickColor: 'التقاط من الشاشة',
  settings: 'الإعدادات',
  language: 'اللغة',
  kindVideo: 'فيديو',
  kindImage: 'صورة',
  kindAudio: 'صوت',
  kindText: 'نص',
  kindEffect: 'تأثيرات',
  renameTrack: 'إعادة تسمية المسار',
  deleteTrack: 'حذف المسار',
  moveUp: 'نقل إلى المسار الأعلى',
  moveDown: 'نقل إلى المسار الأسفل',
  selectAll: 'تحديد الكل',
  copy: 'نسخ',
  cut: 'قصّ',
  paste: 'لصق',
  duplicate: 'تكرار',
  navNodes: 'العُقد',
  nodesPick: 'حدّد مقطعاً لعرض عُقده.',
  nodesOne: 'حدّد مقطعاً واحداً لتعديل عُقده.',
  nodeSource: 'المصدر',
  nodeClip: 'المقطع',
  nodeText: 'النص',
  nodeEffect: 'التأثير',
  nodeOutput: 'الإخراج',
  nodeLinked: 'مرتبط: يتقاطع مع هذا المقطع',
  fieldX: 'الموضع أفقياً',
  fieldY: 'الموضع رأسياً',
  fieldScale: 'الحجم',
  fieldRotation: 'التدوير',
  fieldOpacity: 'الشفافية',
  fieldSpeed: 'السرعة',
  fieldVolume: 'مستوى الصوت',
  fieldContent: 'المحتوى',
  fieldTextSize: 'حجم النص',
  fieldColor: 'اللون',
  fieldEffect: 'التأثير',
  fieldIntensity: 'الشدة',
  fieldDuration: 'المدة',
  fieldSize: 'الأبعاد',
  addText: 'إضافة نص',
  addTextHint: 'يضيف مقطع نص عند المؤشر.',
  textDefault: 'نصّك هنا',
  repeat: 'تكرار',
  back10: 'رجوع 10 ثوانٍ',
  forward10: 'تقدّم 10 ثوانٍ',
  dropToAdd: 'أفلت للإضافة إلى الخط الزمني',
  addMedia: 'إضافة وسائط',
  navText: 'النص',
  navEffects: 'التأثيرات',
  comingSoon: 'قريباً',
  comingSoonHint: 'هذه اللوحة قادمة قريباً.',
  exportSoon: 'سيتوفر التصدير في خطوة التصدير',
  switchLanguage: 'تغيير اللغة',
  projectName: 'اسم المشروع',
  splitHere: 'قسّم هنا',
  removeMedia: 'إزالة من المشروع',
  import: 'استيراد',
  export: 'تصدير',
  media: 'الوسائط',
  preview: 'المعاينة',
  timeline: 'الخط الزمني',
  play: 'تشغيل',
  pause: 'إيقاف مؤقت',
  emptyTitle: 'استورد فيديو للبدء',
  emptyHint: 'أفلت ملفاً هنا أو اخترْه. لا يغادر جهازك أبداً.',
  undo: 'تراجع',
  redo: 'إعادة',
  split: 'تقسيم عند المؤشر',
  delete: 'حذف المقطع',
  zoomIn: 'تكبير',
  zoomOut: 'تصغير',
  addToTimeline: 'إضافة إلى الخط الزمني',
  needSelection: 'ضع المؤشر داخل مقطع لتقسيمه.',
  importing: 'جارٍ الاستيراد…',
  newProject: 'ابدأ مشروعاً جديداً',
  newProjectHint: 'استورد فيديو للبدء. يبقى على جهازك.',
  chooseVideo: 'استيراد فيديو',
  dropHint: 'أو أفلت ملفاً هنا',
  formats: 'MP4 أو MOV أو M4V',
  timelineGuide: 'اسحب فيديو من الوسائط إلى هنا، أو انقر عليه لإضافته',
  previewEmpty: 'أضف مقطعاً إلى الخط الزمني لمعاينته',
  goToTime: 'الانتقال إلى وقت محدد',
  resizeMedia: 'تغيير حجم لوحة الوسائط',
  resizeTimeline: 'تغيير حجم الخط الزمني',
  moveCut: 'تحريك نقطة القطع بين المقطعين',
  help: 'مساعدة',
  zoom: 'تكبير الخط الزمني',
  fit: 'ملاءمة النافذة',
  zoomHint: 'اضغط Ctrl وحرّك العجلة فوق الخط الزمني للتكبير',
};

const dictionaries: Record<Locale, Strings> = { en, ar };

// ---- active language: cookie (shared with the site), then this browser's choice, then the browser language
const COOKIE = 'NEXT_LOCALE';
const STORE_KEY = 'reffect.studio.locale';
const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'ar';

function detect(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    const fromCookie = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE}=`))?.split('=')[1];
    if (isLocale(fromCookie)) return fromCookie;
    const saved = localStorage.getItem(STORE_KEY);
    if (isLocale(saved)) return saved;
  } catch { /* storage can be blocked */ }
  return navigator.languages?.some((l) => l.toLowerCase().startsWith('ar')) ? 'ar' : 'en';
}

let current: Locale = detect();
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

export function setLocale(next: Locale): void {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(STORE_KEY, next);
    const domain = process.env.NEXT_PUBLIC_COOKIE_DOMAIN ? `; domain=${process.env.NEXT_PUBLIC_COOKIE_DOMAIN}` : '';
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax${domain}`;
  } catch { /* the choice still applies for this visit */ }
  listeners.forEach((l) => l());
}

/** Re-renders the caller when the language changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    getLocale,
    () => 'en' as Locale,
  );
}

/** T.key resolves against the active language at the moment it is read. */
export const T = {} as Strings;
for (const key of Object.keys(en) as (keyof Strings)[]) {
  Object.defineProperty(T, key, { enumerable: true, get: () => dictionaries[current][key] });
}
