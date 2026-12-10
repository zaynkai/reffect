import { useTranslations } from 'next-intl';
import { MinimalHeader } from '@/app/_components/MinimalHeader';
import { ctaClass, NotFoundView } from '@/app/_components/NotFoundView';
import { Link } from '@/i18n/navigation';

// Used when a page calls notFound() inside the locale layout.
export default function NotFound() {
  const t = useTranslations('notFound');
  return (
    <>
      <MinimalHeader />
      <NotFoundView
        title={t('title')}
        body={t('body')}
        cta={
          <Link href="/" className={ctaClass}>
            {t('cta')}
          </Link>
        }
      />
    </>
  );
}
