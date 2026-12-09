import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Reffect',
  description: 'Fast, private video editing in your browser.',
};

export const viewport: Viewport = {
  themeColor: '#171717',
};

// Arabic and RTL by default. Locale routing (ar/en) arrives in the i18n step.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
