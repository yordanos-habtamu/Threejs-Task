import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db, byokKeys } from '@/db';
import { getServerSession } from '@/lib/session';
import { TOOL_DEFINITIONS } from '@/engine/shared/toolSchemas';

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({
      status: 'ok',
      authenticated: false,
      provider: 'local',
      model: 'deterministic-planner-v1',
      toolCount: TOOL_DEFINITIONS.length,
    });
  }

  const [activeKey] = await db
    .select({
      id: byokKeys.id,
      label: byokKeys.label,
      provider: byokKeys.provider,
      defaultModel: byokKeys.defaultModel,
      status: byokKeys.status,
    })
    .from(byokKeys)
    .where(eq(byokKeys.userId, session.user.id))
    .orderBy(desc(byokKeys.isDefault), desc(byokKeys.createdAt))
    .limit(1);

  return NextResponse.json({
    status: 'ok',
    authenticated: true,
    provider: activeKey ? activeKey.provider : 'local',
    model: activeKey ? activeKey.defaultModel : 'deterministic-planner-v1',
    keyLabel: activeKey?.label ?? null,
    keyStatus: activeKey?.status ?? null,
    toolCount: TOOL_DEFINITIONS.length,
  });
}
