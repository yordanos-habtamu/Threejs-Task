import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, projects, proposals, revisions } from '@/db';
import { getServerSession } from '@/lib/session';
import { resolveProjectAccess } from '@/lib/projects/access';

const autosaveSchema = z.object({
  sceneManifest: z.record(z.unknown()),
  blobHashes: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(500).default([]),
  objectCount: z.number().int().min(0).default(0),
  thumbnailHash: z.string().regex(/^[0-9a-f]{64}$/).nullable().optional(),
  isCheckpoint: z.boolean().optional(),
  label: z.string().trim().max(120).optional(),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string; proposalId: string }> }
) {
  const { id, proposalId } = await context.params;
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { project, role } = await resolveProjectAccess(id, session.user.id);
  if (!project || (role !== 'owner' && role !== 'editor')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const [proposal] = await db
    .select()
    .from(proposals)
    .where(and(eq(proposals.id, proposalId), eq(proposals.projectId, project.id)))
    .limit(1);

  if (!proposal) {
    return NextResponse.json({ error: 'Proposal not found.' }, { status: 404 });
  }

  const raw = await req.json();
  const parsed = autosaveSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid autosave payload.' },
      { status: 400 }
    );
  }

  const {
    sceneManifest,
    blobHashes,
    objectCount,
    thumbnailHash,
    isCheckpoint = false,
    label,
  } = parsed.data;

  const [latestRev] = await db
    .select()
    .from(revisions)
    .where(eq(revisions.proposalId, proposal.id))
    .orderBy(desc(revisions.versionNumber))
    .limit(1);

  let savedRevision: typeof revisions.$inferSelect;

  // For rolling autosaves, overwrite the latest non-checkpoint revision in-place
  // so multi-hour sessions stay lean while checkpoints remain immutable snapshots.
  if (!isCheckpoint && latestRev && !latestRev.isCheckpoint) {
    const [updated] = await db
      .update(revisions)
      .set({
        sceneManifest,
        blobHashes,
        createdBy: session.user.id,
        createdAt: new Date(),
      })
      .where(eq(revisions.id, latestRev.id))
      .returning();
    savedRevision = updated;
  } else {
    const nextVersion = (latestRev?.versionNumber || 0) + 1;
    const [inserted] = await db
      .insert(revisions)
      .values({
        proposalId: proposal.id,
        parentRevisionId: latestRev?.id ?? null,
        versionNumber: nextVersion,
        label: isCheckpoint ? label || `Checkpoint v${nextVersion}` : null,
        isCheckpoint,
        sceneManifest,
        blobHashes,
        createdBy: session.user.id,
      })
      .returning();
    savedRevision = inserted;
  }

  await db
    .update(proposals)
    .set({ headRevisionId: savedRevision.id, updatedAt: new Date() })
    .where(eq(proposals.id, proposal.id));

  const projectUpdates: Partial<typeof projects.$inferInsert> = {
    objectCount,
    activeProposalId: proposal.id,
    updatedAt: new Date(),
  };
  if (thumbnailHash) {
    projectUpdates.thumbnailHash = thumbnailHash;
  }

  await db.update(projects).set(projectUpdates).where(eq(projects.id, project.id));

  return NextResponse.json({
    ok: true,
    revision: {
      id: savedRevision.id,
      versionNumber: savedRevision.versionNumber,
      label: savedRevision.label,
      isCheckpoint: savedRevision.isCheckpoint,
      createdAt: savedRevision.createdAt,
    },
  });
}
