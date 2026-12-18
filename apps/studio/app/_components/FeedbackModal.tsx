'use client';

import { useState } from 'react';
import { collectDiagnostics } from '../_lib/diagnostics';
import { FEEDBACK_ISSUES_URL, FEEDBACK_URL } from '../_lib/links';
import { T, useLocale } from '../_lib/strings';
import { useStudio } from '../_state/studio';
import { Modal } from './Modal';
import { pillPrimary, pillSecondary } from './ui';

const ISSUE_BODY_LIMIT = 5000; // a link that is too long is refused by the browser or the site

/** A message to the team. Technical details (never the project) can go with it. */
export function FeedbackModal({ onClose }: { onClose(): void }) {
  const locale = useLocale();
  const [message, setMessage] = useState('');
  const [withDetails, setWithDetails] = useState(true);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async () => {
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    setFailed(false);
    const details = withDetails ? await collectDiagnostics() : null;
    try {
      if (FEEDBACK_URL) {
        const res = await fetch(FEEDBACK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, locale, details }) });
        if (!res.ok) throw new Error(String(res.status));
        useStudio.getState().showToast(T.feedbackThanks);
      } else {
        const body = `${text}${details ? `\n\n<details><summary>Technical details</summary>\n\n\`\`\`json\n${JSON.stringify(details, null, 2)}\n\`\`\`\n</details>` : ''}`.slice(0, ISSUE_BODY_LIMIT);
        window.open(`${FEEDBACK_ISSUES_URL}?title=${encodeURIComponent(text.split('\n')[0]!.slice(0, 80))}&body=${encodeURIComponent(body)}`, '_blank', 'noopener,noreferrer');
      }
      onClose();
    } catch {
      setFailed(true);
      setSending(false);
    }
  };

  return (
    <Modal title={T.feedbackTitle} onClose={onClose} maxWidth="32rem">
      <div className="flex flex-col gap-4">
        <textarea
          dir="auto"
          autoFocus
          rows={6}
          maxLength={4000}
          value={message}
          placeholder={T.feedbackPlaceholder}
          onChange={(e) => setMessage(e.target.value)}
          className="bg-canvas text-fg w-full resize-none rounded-md p-3 text-sm outline-2 outline-transparent focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]"
        />
        <label className="text-fg-muted flex items-start gap-2 text-xs">
          <input type="checkbox" checked={withDetails} onChange={(e) => setWithDetails(e.target.checked)} className="accent-cyan mt-0.5" />
          {T.feedbackInclude}
        </label>
        {!FEEDBACK_URL && <p className="text-fg-subtle text-[11px]">{T.feedbackOpensIssue}</p>}
        {failed && <p role="alert" className="text-crimson text-xs">{T.feedbackFailed}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={pillSecondary}>{T.confirmCancel}</button>
          <button type="button" disabled={!message.trim() || sending} onClick={send} className={pillPrimary}>{T.feedbackSend}</button>
        </div>
      </div>
    </Modal>
  );
}
