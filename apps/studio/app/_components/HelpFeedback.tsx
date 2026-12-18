'use client';

import { useState } from 'react';
import { HELP_URL } from '../_lib/links';
import { T } from '../_lib/strings';
import { FeedbackModal } from './FeedbackModal';
import { HelpIcon, MessageIcon } from './Icons';
import { ghostBtn } from './ui';

/** Help and Send feedback. Icons alone where the header is tight, with their words on wide screens. */
export function HelpFeedback({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <a href={HELP_URL} target="_blank" rel="noreferrer" aria-label={T.help} data-tip={T.help} className={ghostBtn}>
        <HelpIcon size={16} />
        <span className="hidden xl:inline">{T.help}</span>
      </a>
      <button type="button" aria-haspopup="dialog" aria-label={T.feedbackTitle} data-tip={T.feedbackTitle} onClick={() => setOpen(true)} className={ghostBtn}>
        <MessageIcon size={16} />
        <span className="hidden xl:inline">{T.feedbackTitle}</span>
      </button>
      {open && <FeedbackModal onClose={() => setOpen(false)} />}
    </div>
  );
}
