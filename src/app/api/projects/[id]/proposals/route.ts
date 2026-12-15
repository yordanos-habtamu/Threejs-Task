import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, projects, proposals, revisions } from '@/db';
import { getServerSession } from '@/lib/session';
import { resolveProjectAccess } from '@/lib/projects/access';

const createProposalSchema = z.object({
  name: z.string().trim().min(1).max(80),
  sourceProposalId: z.string().uuid().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { project, role } = await resolveProjectAccess(id, session.user.id);
  if (!project || (role !== 'owner' && role !== 'editor')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const raw = await req.json();
  const parsed = createProposalSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid proposal name.' },
      { status: 400 }
    );
  }

  // Copy-on-write: clone the head revision's JSON manifest & blob hash pointers (0 extra blob bytes!)
  const sourceId = parsed.data.sourceProposalId || project.activeProposalId;
  let baseManifest: unknown = { schemaVersion: 2, objects: [], lighting: null };
  let baseBlobHashes: string[] = [];

  if (sourceId) {
    const [srcProposal] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.id, sourceId))
      .limit(1);

    if (srcProposal?.headRevisionId) {
      const [headRev] = await db
        .select()
        .from(revisions)
        .where(eq(revisions.id, srcProposal.headRevisionId))
        .limit(1);
      if (headRev) {
        baseManifest = headRev.sceneManifest;
        baseBlobHashes = headRev.blobHashes || [];
      }
    }
  }

  const [newProposal] = await db
    .insert(proposals)
    .values({
      projectId: project.id,
      name: parsed.data.name,
    })
    .returning();

  const [initialRev] = await db
    .insert(revisions)
    .values({
      proposalId: newProposal.id,
      versionNumber: 1,
      label: `Branched as "${parsed.data.name}"`,
      isCheckpoint: true,
      sceneManifest: baseManifest,
      blobHashes: baseBlobHashes,
      createdBy: session.user.id,
    })
    .returning();

  const [updatedProposal] = await db
    .update(proposals)
    .set({ headRevisionId: initialRev.id, updatedAt: new Date() })
    .where(eq(proposals.id, newProposal.id))
    .returning();

  await db
    .update(projects)
    .set({ activeProposalId: updatedProposal.id, updatedAt: new Date() })
    .where(eq(projects.id, project.id));

  return NextResponse.json(
    { proposal: updatedProposal, revision: initialRev },
    { status: 201 }
  );
}
