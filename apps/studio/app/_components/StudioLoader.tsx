'use client';

import dynamic from 'next/dynamic';

// The studio needs browser APIs (WebCodecs, Canvas, File), so it never renders on the server.
const Studio = dynamic(() => import('./Studio'), { ssr: false });

export function StudioLoader({ projectId }: { projectId: string }) {
  return <Studio projectId={projectId} />;
}
