import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, projectChatMessages } from '@/db';
import { getServerSession } from '@/lib/session';
import { resolveProjectAccess } from '@/lib/projects/access';

const appendMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(12000),
  blueprint: z.string().max(12000).nullable().optional(),
  actionsSummary: z
    .array(
      z.object({
        tool: z.string().max(64),
        success: z.boolean().optional(),
      })
    )
    .max(60)
    .optional(),
  provider: z.string().max(40).nullable().optional(),
  model: z.string().max(120).nullable().optional(),
  imageCount: z.number().int().min(0).max(10).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getServerSession();
  const url = new URL(req.url);
  const shareToken = url.searchParams.get('share');

  const { project, role } = await resolveProjectAccess(
    id,
    session?.user?.id ?? null,
    shareToken
  );

  if (!project || !role) {
    return NextResponse.json({ error: 'Not found or access denied.' }, { status: 404 });
  }

  const rows = await db
    .select()
    .from(projectChatMessages)
    .where(eq(projectChatMessages.projectId, project.id))
    .orderBy(asc(projectChatMessages.createdAt))
    .limit(100);

  return NextResponse.json({ messages: rows });
}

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
  const parsed = appendMessageSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid chat message.' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const [created] = await db
    .insert(projectChatMessages)
    .values({
      projectId: project.id,
      userId: session.user.id,
      role: d.role,
      content: d.content,
      blueprint: d.blueprint ?? null,
      actionsSummary: d.actionsSummary ?? [],
      provider: d.provider ?? null,
      model: d.model ?? null,
      imageCount: d.imageCount ?? 0,
    })
    .returning();

  return NextResponse.json({ message: created }, { status: 201 });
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
  if (!project || (role !== 'owner' && role !== 'editor')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await db
    .delete(projectChatMessages)
    .where(eq(projectChatMessages.projectId, project.id));

  return NextResponse.json({ ok: true });
}
