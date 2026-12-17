import { StudioLoader } from '../../_components/StudioLoader';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudioLoader projectId={id} />;
}
