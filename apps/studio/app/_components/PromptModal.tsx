'use client';

import { useState } from 'react';
import { T } from '../_lib/strings';
import { Modal } from './Modal';
import { pillPrimary, pillSecondary } from './ui';

/** Asks for one line of text. Enter saves. */
export function PromptModal({ title, initial, placeholder, onSubmit, onClose }: { title: string; initial: string; placeholder?: string; onSubmit(value: string): void; onClose(): void }) {
  const [value, setValue] = useState(initial);
  const submit = () => { onSubmit(value.trim()); onClose(); };
  return (
    <Modal title={title} onClose={onClose} maxWidth="26rem">
      <input
        dir="auto"
        autoFocus
        maxLength={80}
        value={value}
        placeholder={placeholder}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        className="bg-canvas text-fg h-9 w-full rounded-md px-3 text-sm outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
      />
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={pillSecondary}>{T.confirmCancel}</button>
        <button type="button" onClick={submit} className={pillPrimary}>{T.save}</button>
      </div>
    </Modal>
  );
}
