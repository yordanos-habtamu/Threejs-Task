import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db, projectChatMessages, proposals, revisions } from '@/db';
import { getServerSession } from '@/lib/session';
import { resolveProjectAccess } from '@/lib/projects/access';
import { getSiteUrl } from '@/lib/site';
import { formatAgentHandoffMarkdown } from '@/lib/ai/chatContext';

/**
 * Agent-Readable Chat & Scene Handoff Export.
 * Supports `?format=md` (default, ideal for pasting/fetching into another AI agent)
 * or `?format=json` (structured payload), authenticated or via `?share=<token>`.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getServerSession();
  const url = new URL(req.url);
  const shareToken = url.searchParams.get('share');
  const format = (url.searchParams.get('format') || 'md').toLowerCase();

  const { project, role } = await resolveProjectAccess(
    id,
    session?.user?.id ?? null,
    shareToken
  );

  if (!project || !role) {
    return NextResponse.json({ error: 'Not found or access denied.' }, { status: 404 });
  }

  const messages = await db
    .select()
    .from(projectChatMessages)
    .where(eq(projectChatMessages.projectId, project.id))
    .orderBy(asc(projectChatMessages.createdAt))
    .limit(200);

  // Pull current active proposal objects for complete 3D context
  let sceneObjects: Array<{ name?: string; type?: string }> = [];
  if (project.activeProposalId) {
    const [prop] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.id, project.activeProposalId))
      .limit(1);
    if (prop?.headRevisionId) {
      const [rev] = await db
        .select({ sceneManifest: revisions.sceneManifest })
        .from(revisions)
        .where(eq(revisions.id, prop.headRevisionId))
        .limit(1);
      const manifest = rev?.sceneManifest as {
        objects?: Array<{ name?: string; type?: string }>;
      } | null;
      if (Array.isArray(manifest?.objects)) {
        sceneObjects = manifest.objects.map((o) => ({ name: o.name, type: o.type }));
      }
    }
  }

  const siteUrl = getSiteUrl();
  const shareUrl =
    project.shareMode === 'link_view' && project.shareToken
      ? `${siteUrl}/projects/${project.id}?share=${project.shareToken}`
      : null;

  if (format === 'json') {
    return NextResponse.json({
      schema: 'tessel.agent-handoff.v1',
      project: {
        id: project.id,
        name: project.name,
        objectCount: project.objectCount,
        viewerUrl: shareUrl,
      },
      sceneObjects,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
        blueprint: m.blueprint,
        actionsSummary: m.actionsSummary,
        provider: m.provider,
        model: m.model,
        imageCount: m.imageCount,
        createdAt: m.createdAt,
      })),
    });
  }

  const markdown = formatAgentHandoffMarkdown({
    projectName: project.name,
    projectId: project.id,
    siteUrl,
    shareUrl,
    objectCount: project.objectCount,
    sceneObjects,
    messages,
  });

  return new Response(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
