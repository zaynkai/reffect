'use client';

import dynamic from 'next/dynamic';

// IndexedDB and the browser's storage only exist in the browser.
const ProjectsPage = dynamic(() => import('./ProjectsPage'), { ssr: false });

export function ProjectsLoader() {
  return <ProjectsPage />;
}
