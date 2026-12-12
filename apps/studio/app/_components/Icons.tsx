import type { ReactNode } from 'react';

const base = { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const icon = (d: ReactNode) => function Icon({ size = 16 }: { size?: number }) { return <svg {...base} width={size} height={size}>{d}</svg>; };

export const UndoIcon = icon(<><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>);
export const RedoIcon = icon(<><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>);
export const SplitIcon = icon(<><path d="M12 3v18" /><path d="M5 7h4v10H5z" /><path d="M15 7h4v10h-4z" /></>);
export const TrashIcon = icon(<><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>);
export const PlusIcon = icon(<><path d="M12 5v14M5 12h14" /></>);
export const MinusIcon = icon(<><path d="M5 12h14" /></>);
export const UploadIcon = icon(<><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M5 20h14" /></>);
export const FilmIcon = icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>);

const filled = { viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true } as const;
export function PlayIcon({ size = 16 }: { size?: number }) {
  return <svg {...filled} width={size} height={size}><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>;
}
export function PauseIcon({ size = 16 }: { size?: number }) {
  return <svg {...filled} width={size} height={size}><rect x="6" y="5" width="4.2" height="14" rx="1.2" /><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" /></svg>;
}
