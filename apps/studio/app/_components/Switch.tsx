'use client';

/** An on/off switch. Always left-to-right inside, so "on" is the same side in every language. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      dir="ltr"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${checked ? 'bg-cyan' : 'bg-white/20'}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.5)] ${checked ? 'translate-x-4' : ''}`} />
    </button>
  );
}
