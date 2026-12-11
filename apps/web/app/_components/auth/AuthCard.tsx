'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { motion as tokens } from '@reffect/design';
import { Link } from '@/i18n/navigation';
import { requestCode, verifyCode } from '@/lib/auth/client';
import { SOCIAL_PROVIDERS } from '@/lib/auth/providers';
import { STUDIO_URL } from '@/lib/config';
import { fieldBase, focusRing, focusRingError, linkFocus, primaryBtn, secondaryBtn } from '@/lib/ui';
import { GoogleIcon } from './GoogleIcon';
import { OtpInput } from './OtpInput';

type Mode = 'signin' | 'signup';
type Step = 'start' | 'code' | 'done';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SECONDS = 30;

export function AuthCard({ mode }: { mode: Mode }) {
  const t = useTranslations('auth');
  const [step, setStep] = useState<Step>('start');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState(false);

  // Focus management: the main input of every step is ready to type into right away.
  const emailEl = useRef<HTMLInputElement | null>(null);
  const emailRef = useCallback((el: HTMLInputElement | null) => {
    emailEl.current = el;
    el?.focus({ preventScroll: true });
  }, []);
  const doneRef = useCallback((el: HTMLAnchorElement | null) => {
    el?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (step !== 'code' || seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [step, seconds]);

  const sendCode = async () => {
    setPending(true);
    setError(null);
    try {
      await requestCode(email.trim());
      setCode('');
      setSeconds(RESEND_SECONDS);
      setStep('code');
    } catch {
      setError(t('errors.generic'));
    } finally {
      setPending(false);
    }
  };

  const onSubmitEmail = (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError(t('errors.emailInvalid'));
      emailEl.current?.focus();
      return;
    }
    void sendCode();
  };

  const onCodeChange = async (value: string) => {
    setCode(value);
    setError(null);
    if (value.length !== 6) return;
    setPending(true);
    try {
      const ok = await verifyCode(email.trim(), value);
      if (ok) setStep('done');
      else {
        setError(t('errors.codeInvalid'));
        setCode(''); // clearing re-focuses the first box so the user can retype at once
      }
    } catch {
      setError(t('errors.generic'));
    } finally {
      setPending(false);
    }
  };

  const fade = {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -8 },
    transition: { duration: tokens.duration.base, ease: tokens.ease.standard },
  };

  return (
    <div className="relative w-full max-w-md">
      {/* Restrained brand glow: three accents, very low opacity, purely decorative. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 -top-10 flex justify-center blur-3xl">
        <span className="bg-cyan/15 size-32 rounded-full" />
        <span className="bg-amber/10 -mx-8 size-32 rounded-full" />
        <span className="bg-crimson/15 size-32 rounded-full" />
      </div>

      <div className="bg-bg relative rounded-xl p-6 sm:p-8">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} {...fade}>
            {step === 'start' && (
              <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-2 text-center">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t(`${mode}.title`)}</h1>
                  <p className="text-fg-muted text-sm">{t(`${mode}.subtitle`)}</p>
                </div>

                <div className="flex flex-col gap-3">
                  {SOCIAL_PROVIDERS.map((p) => (
                    <button key={p.id} type="button" className={secondaryBtn} onClick={() => setNotice(true)}>
                      <GoogleIcon />
                      {t('google')}
                    </button>
                  ))}
                </div>

                <div className="text-fg-subtle flex items-center gap-4 text-xs">
                  <span className="bg-line h-px flex-1" />
                  {t('or')}
                  <span className="bg-line h-px flex-1" />
                </div>

                <form onSubmit={onSubmitEmail} noValidate className="flex flex-col gap-3">
                  <label htmlFor="email" className="text-fg-muted text-sm">
                    {t('email.label')}
                  </label>
                  <input
                    id="email"
                    ref={emailRef}
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    inputMode="email"
                    placeholder={t('email.placeholder')}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'auth-error' : undefined}
                    className={`${fieldBase} ${
                      error ? `border-crimson ${focusRingError}` : `border-line-strong ${focusRing}`
                    }`}
                  />
                  {error && (
                    <p id="auth-error" role="alert" className="text-crimson text-sm">
                      {error}
                    </p>
                  )}
                  <button type="submit" disabled={pending} className={primaryBtn}>
                    {t('email.submit')}
                  </button>
                </form>

                <a
                  href={STUDIO_URL}
                  className={`text-fg-muted hover:text-fg text-center text-sm underline underline-offset-4 transition-colors ${linkFocus}`}
                >
                  {t('guest.label')}
                </a>
                <p className="text-fg-subtle -mt-3 text-center text-xs">{t('guest.hint')}</p>
              </div>
            )}

            {step === 'code' && (
              <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-2 text-center">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('code.title')}</h1>
                  <p className="text-fg-muted text-sm">
                    {t('code.subtitle')} <bdi dir="ltr" className="text-fg">{email.trim()}</bdi>
                  </p>
                </div>

                <OtpInput
                  value={code}
                  onChange={onCodeChange}
                  label={t('code.label')}
                  disabled={pending}
                  invalid={!!error}
                />
                <div aria-live="polite" className="min-h-5 text-center text-sm">
                  {error && <p className="text-crimson">{error}</p>}
                </div>

                <div className="flex flex-col items-center gap-2 text-sm">
                  <button
                    type="button"
                    disabled={seconds > 0 || pending}
                    onClick={() => void sendCode()}
                    className={`text-fg-muted hover:text-fg underline underline-offset-4 transition-colors disabled:no-underline disabled:opacity-60 ${linkFocus}`}
                  >
                    {seconds > 0 ? t('code.resendIn', { seconds }) : t('code.resend')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('start');
                      setError(null);
                    }}
                    className={`text-fg-subtle hover:text-fg-muted transition-colors ${linkFocus}`}
                  >
                    {t('code.change')}
                  </button>
                </div>
              </div>
            )}

            {step === 'done' && (
              <div className="flex flex-col gap-6 text-center">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('done.title')}</h1>
                <p className="text-fg-muted text-sm">{t('done.body')}</p>
                <a ref={doneRef} href={STUDIO_URL} className={`${primaryBtn} flex items-center justify-center`}>
                  {t('done.cta')}
                </a>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <p aria-live="polite" className="text-amber mt-6 min-h-4 text-center text-xs">
          {notice ? t('preview') : ''}
        </p>
      </div>

      <p className="text-fg-muted mt-6 text-center text-sm">
        {t(`${mode}.switchPrompt`)}{' '}
        <Link
          href={mode === 'signin' ? '/signup' : '/signin'}
          className={`text-fg font-medium underline underline-offset-4 ${linkFocus}`}
        >
          {t(`${mode}.switchAction`)}
        </Link>
      </p>
      <p className="text-fg-subtle mt-4 text-center text-xs">{t('legal')}</p>
    </div>
  );
}
