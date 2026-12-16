import { and, eq } from 'drizzle-orm';
import { db, projects, projectMembers } from '@/db';

export type ProjectRole = 'owner' | 'editor' | 'viewer';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveProjectAccess(
  projectId: string,
  userId: string | null,
  shareToken: string | null = null
): Promise<{
  project: typeof projects.$inferSelect | null;
  role: ProjectRole | null;
}> {
  if (!UUID_RE.test(projectId)) {
    return { project: null, role: null };
  }

  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (!project) {
    return { project: null, role: null };
  }

  if (userId && project.ownerId === userId) {
    return { project, role: 'owner' };
  }

  if (userId) {
    const [member] = await db
      .select()
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, project.id),
          eq(projectMembers.userId, userId)
        )
      )
      .limit(1);

    if (member) {
      return {
        project,
        role: (member.role as ProjectRole) || 'viewer',
      };
    }
  }

  // Free read-only Viewer link (Autodesk Forma style)
  if (
    project.shareMode === 'link_view' &&
    project.shareToken &&
    shareToken &&
    project.shareToken === shareToken
  ) {
    return { project, role: 'viewer' };
  }

  return { project, role: null };
}
