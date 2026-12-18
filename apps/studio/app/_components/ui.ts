// Shared class strings for the studio chrome. Compact controls, small corners, no borders.
export const iconBtn =
  'text-fg-muted hover:text-fg hover:bg-raised inline-flex size-8 shrink-0 items-center justify-center rounded-sm transition-shadow duration-200 ease-standard disabled:pointer-events-none disabled:opacity-35 outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]';

export const sectionCard = 'bg-bg flex min-h-0 min-w-0 flex-col overflow-hidden rounded-sm';
export const sectionLabel = 'text-fg-muted text-xs font-medium';

const pill =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-medium transition-shadow duration-200 ease-standard outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] disabled:cursor-default disabled:opacity-60';
/** Same language as the primary and secondary buttons on the site: fully round. */
export const pillPrimary = `${pill} bg-white text-black hover:bg-fg-muted`;
export const pillSecondary = `${pill} border border-line-strong text-fg hover:bg-raised disabled:text-fg-subtle`;

/** Drag payload from the Media panel to the timeline. */
export const MEDIA_MIME = 'application/x-reffect-media';

/** A quiet text button for header and toolbar controls (language, zoom readout). */
export const textBtn =
  'text-fg-muted hover:text-fg hover:bg-raised inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs transition-shadow duration-200 ease-standard outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]';

/** A quiet text button for the header: no fill until hovered. */
export const ghostBtn = 'text-fg-muted hover:text-fg hover:bg-raised inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs outline-2 outline-transparent transition-[box-shadow,background-color,color] duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]';
