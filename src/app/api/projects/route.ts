import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, projects, proposals, revisions, workspaces } from '@/db';
import { getServerSession } from '@/lib/session';

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  initialManifest: z.record(z.unknown()).optional(),
});

const EMPTY_MANIFEST = {
  schemaVersion: 2,
  objects: [],
  lighting: null,
};

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const list = await db
    .select()
    .from(projects)
    .where(eq(projects.ownerId, session.user.id))
    .orderBy(desc(projects.updatedAt));

  return NextResponse.json({ projects: list });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const raw = await req.json();
    const parsed = createProjectSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid project data.' },
        { status: 400 }
      );
    }

    const [personalWs] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.ownerId, session.user.id), eq(workspaces.isPersonal, true)))
      .limit(1);

    const [project] = await db
      .insert(projects)
      .values({
        workspaceId: personalWs?.id ?? null,
        ownerId: session.user.id,
        name: parsed.data.name,
        description: parsed.data.description || '',
      })
      .returning();

    const [mainProposal] = await db
      .insert(proposals)
      .values({
        projectId: project.id,
        name: 'Main',
      })
      .returning();

    const [initialRev] = await db
      .insert(revisions)
      .values({
        proposalId: mainProposal.id,
        versionNumber: 1,
        label: 'Initial Project',
        isCheckpoint: true,
        sceneManifest: parsed.data.initialManifest || EMPTY_MANIFEST,
        blobHashes: [],
        createdBy: session.user.id,
      })
      .returning();

    await db
      .update(proposals)
      .set({ headRevisionId: initialRev.id, updatedAt: new Date() })
      .where(eq(proposals.id, mainProposal.id));

    const [updatedProject] = await db
      .update(projects)
      .set({ activeProposalId: mainProposal.id, updatedAt: new Date() })
      .where(eq(projects.id, project.id))
      .returning();

    return NextResponse.json(
      { project: updatedProject, proposal: mainProposal, revision: initialRev },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create project.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
