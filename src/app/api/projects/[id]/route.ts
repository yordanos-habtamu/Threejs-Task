import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, projects, proposals, revisions } from '@/db';
import { getServerSession } from '@/lib/session';
import { resolveProjectAccess } from '@/lib/projects/access';

const patchProjectSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  activeProposalId: z.string().uuid().optional(),
  shareMode: z.enum(['private', 'link_view']).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getServerSession();
  const url = new URL(req.url);
  const shareToken = url.searchParams.get('share');
  const requestedProposalId = url.searchParams.get('proposalId');
  const requestedRevisionId = url.searchParams.get('revisionId');

  const { project, role } = await resolveProjectAccess(
    id,
    session?.user?.id ?? null,
    shareToken
  );

  if (!project || !role) {
    return NextResponse.json({ error: 'Project not found or access denied.' }, { status: 404 });
  }

  const projectProposals = await db
    .select()
    .from(proposals)
    .where(eq(proposals.projectId, project.id))
    .orderBy(asc(proposals.createdAt));

  const activeProposal =
    projectProposals.find((p) => p.id === (requestedProposalId || project.activeProposalId)) ||
    projectProposals[0] ||
    null;

  let activeRevision: typeof revisions.$inferSelect | null = null;
  let recentRevisions: Array<{
    id: string;
    versionNumber: number;
    label: string | null;
    isCheckpoint: boolean;
    createdAt: Date;
  }> = [];

  if (activeProposal) {
    recentRevisions = await db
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
      .limit(25);

    const targetRevId = requestedRevisionId || activeProposal.headRevisionId;
    if (targetRevId) {
      const [rev] = await db
        .select()
        .from(revisions)
        .where(eq(revisions.id, targetRevId))
        .limit(1);
      activeRevision = rev || null;
    }
  }

  return NextResponse.json({
    project,
    role,
    proposals: projectProposals,
    activeProposal,
    activeRevision,
    revisions: recentRevisions,
  });
}

export async function PATCH(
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
  const parsed = patchProjectSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid update.' },
      { status: 400 }
    );
  }

  const updates: Partial<typeof projects.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.description !== undefined) updates.description = parsed.data.description;
  if (parsed.data.activeProposalId !== undefined) {
    updates.activeProposalId = parsed.data.activeProposalId;
  }
  if (parsed.data.shareMode !== undefined) {
    updates.shareMode = parsed.data.shareMode;
    if (parsed.data.shareMode === 'link_view' && !project.shareToken) {
      updates.shareToken = crypto.randomBytes(16).toString('hex');
    }
  }

  const [updated] = await db
    .update(projects)
    .set(updates)
    .where(eq(projects.id, project.id))
    .returning();

  return NextResponse.json({ project: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { project, role } = await resolveProjectAccess(id, session.user.id);
  if (!project || role !== 'owner') {
    return NextResponse.json({ error: 'Only the project owner can delete it.' }, { status: 403 });
  }

  await db.delete(projects).where(eq(projects.id, project.id));
  return NextResponse.json({ ok: true });
}
