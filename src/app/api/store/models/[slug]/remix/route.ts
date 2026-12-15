import { NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { db, projects, proposals, revisions, storeModels, workspaces } from '@/db';
import { getServerSession } from '@/lib/session';

/**
 * Copy-on-write Remix: creates a brand-new Project in the caller's workspace
 * referencing the Store model's editable sceneManifest & immutable GLB blobs (0 extra blob bytes).
 */
export async function POST(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Please sign in to remix this model.' }, { status: 401 });
  }

  const { slug } = await context.params;
  const [model] = await db
    .select()
    .from(storeModels)
    .where(eq(storeModels.slug, slug))
    .limit(1);

  if (!model) {
    return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
  }

  const [personalWs] = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.ownerId, session.user.id), eq(workspaces.isPersonal, true)))
    .limit(1);

  const manifest = model.sceneManifest || {
    schemaVersion: 2,
    objects: [
      {
        id: crypto.randomUUID(),
        name: model.title,
        type: 'imported',
        parentId: null,
        visible: true,
        locked: false,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        geometryBlobHash: model.glbBlobHash,
        material: { color: '#d4d4d8', roughness: 0.45, metalness: 0.1 },
      },
    ],
    lighting: null,
  };

  const [project] = await db
    .insert(projects)
    .values({
      workspaceId: personalWs?.id ?? null,
      ownerId: session.user.id,
      name: `${model.title} (Remix)`,
      description: `Remixed from Community Store: ${model.title}`,
      thumbnailHash: model.thumbnailHash,
      objectCount: Number((model.meshStats as { objectCount?: number })?.objectCount || 1),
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
      label: `Remixed from "${model.title}"`,
      isCheckpoint: true,
      sceneManifest: manifest,
      blobHashes: [model.glbBlobHash],
      createdBy: session.user.id,
    })
    .returning();

  await db
    .update(proposals)
    .set({ headRevisionId: initialRev.id })
    .where(eq(proposals.id, mainProposal.id));

  await db
    .update(projects)
    .set({ activeProposalId: mainProposal.id })
    .where(eq(projects.id, project.id));

  await db
    .update(storeModels)
    .set({ remixCount: sql`${storeModels.remixCount} + 1` })
    .where(eq(storeModels.id, model.id));

  return NextResponse.json({ projectId: project.id }, { status: 201 });
}
