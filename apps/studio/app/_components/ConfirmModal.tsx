'use client';

import { T } from '../_lib/strings';
import { Modal } from './Modal';
import { pillSecondary } from './ui';

/** A question before something that cannot be undone. Cancel has the focus, so Enter never confirms by accident. */
export function ConfirmModal({ title, body, confirmLabel, danger = false, onConfirm, onClose }: { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm(): void; onClose(): void }) {
  return (
    <Modal title={title} onClose={onClose} maxWidth="26rem">
      <p className="text-fg-muted text-sm">{body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={pillSecondary}>{T.confirmCancel}</button>
        <button
          type="button"
          onClick={() => { onConfirm(); onClose(); }}
          className={`inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-medium outline-2 outline-transparent transition-shadow duration-200 focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${danger ? 'bg-crimson text-on-crimson hover:opacity-90' : 'bg-white text-black hover:bg-fg-muted'}`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
