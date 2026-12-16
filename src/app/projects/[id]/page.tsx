import { notFound, redirect } from 'next/navigation';
import { asc, desc, eq } from 'drizzle-orm';
import { db, proposals, revisions } from '@/db';
import { getServerSession } from '@/lib/session';
import { resolveProjectAccess } from '@/lib/projects/access';
import { StudioCanvas } from '@/components/studio/StudioCanvas';
import '@/app/studio/studio.css';

export default async function ProjectEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ share?: string; proposalId?: string }>;
}) {
  const { id } = await params;
  const { share, proposalId } = await searchParams;
  const session = await getServerSession();

  const { project, role } = await resolveProjectAccess(
    id,
    session?.user?.id ?? null,
    share || null
  );

  if (!project) {
    notFound();
  }

  if (!role) {
    if (!session?.user) {
      redirect('/login');
    }
    notFound();
  }

  const projectProposals = await db
    .select({
      id: proposals.id,
      name: proposals.name,
      headRevisionId: proposals.headRevisionId,
    })
    .from(proposals)
    .where(eq(proposals.projectId, project.id))
    .orderBy(asc(proposals.createdAt));

  const activeProposal =
    projectProposals.find((p) => p.id === (proposalId || project.activeProposalId)) ||
    projectProposals[0] ||
    null;

  let initialManifest: unknown = null;
  let initialRevisions: Array<{
    id: string;
    versionNumber: number;
    label: string | null;
    isCheckpoint: boolean;
    createdAt: string;
  }> = [];

  if (activeProposal) {
    if (activeProposal.headRevisionId) {
      const [headRev] = await db
        .select()
        .from(revisions)
        .where(eq(revisions.id, activeProposal.headRevisionId))
        .limit(1);
      initialManifest = headRev?.sceneManifest || null;
    }

    const revRows = await db
      .select({
        id: revisions.id,
        versionNumber: revisions.versionNumber,
        label: revisions.label,
        isCheckpoint: revisions.isCheckpoint,
        createdAt: revisions.createdAt,
      })
      .from(revisions)
      .where(eq(revisions.proposalId, activeProposal.id))
      .orderBy(desc(revisions.versionNumber))
      .limit(20);

    initialRevisions = revRows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  return (
    <StudioCanvas
      userEmail={session?.user?.email || 'Guest Viewer'}
      projectContext={{
        projectId: project.id,
        projectName: project.name,
        role,
        shareMode: project.shareMode as 'private' | 'link_view',
        shareToken: project.shareToken,
        proposals: projectProposals,
        activeProposalId: activeProposal?.id || null,
        initialManifest,
        revisions: initialRevisions,
      }}
    />
  );
}
