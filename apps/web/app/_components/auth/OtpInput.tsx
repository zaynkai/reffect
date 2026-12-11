'use client';

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { normalizeDigits } from '@/lib/auth/client';
import { focusRing, focusRingError } from '@/lib/ui';

type Props = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
};

export function OtpInput({ value, onChange, label, length = 6, disabled, invalid }: Props) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const focusAt = (i: number) => refs.current[Math.min(Math.max(i, 0), length - 1)]?.focus();

  // Ready to type immediately, and again after a wrong code is cleared.
  useEffect(() => {
    if (!disabled && value.length === 0) refs.current[0]?.focus({ preventScroll: true });
  }, [disabled, value.length]);

  const onInput = (i: number, raw: string) => {
    const digits = normalizeDigits(raw);
    if (!digits) return;
    const next = (value.slice(0, i) + digits).slice(0, length);
    onChange(next);
    focusAt(next.length);
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const idx = value[i] ? i : i - 1;
      if (idx < 0) return;
      onChange(value.slice(0, idx));
      focusAt(idx);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = normalizeDigits(e.clipboardData.getData('text')).slice(0, length);
    onChange(digits);
    focusAt(digits.length);
  };

  return (
    // Digits always read left to right, even on the Arabic page.
    <div dir="ltr" className="flex justify-center gap-2" role="group" aria-label={label}>
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={value[i] ?? ''}
          onChange={(e) => onInput(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={onPaste}
          // Pointer presses go to the first empty box; programmatic and keyboard focus are left alone.
          onMouseDown={(e) => {
            e.preventDefault();
            focusAt(Math.min(i, value.length));
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          disabled={disabled}
          aria-label={`${label} ${i + 1}`}
          aria-invalid={invalid || undefined}
          className={`bg-canvas text-fg h-12 min-w-0 max-w-12 flex-1 rounded-lg border text-center text-xl font-medium disabled:opacity-50 ${
            invalid ? `border-crimson ${focusRingError}` : `border-line-strong ${focusRing}`
          }`}
        />
      ))}
    </div>
  );
}
