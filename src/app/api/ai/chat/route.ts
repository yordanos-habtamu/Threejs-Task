import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db, byokKeys, aiUsageLogs } from '@/db';
import { getServerSession } from '@/lib/session';
import { decryptApiKey } from '@/lib/crypto/byokVault';
import { planUserRequest } from '@/lib/ai/llmProvider';

export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: 'Please sign in to use the AI assistant.' },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const images = Array.isArray(body.images) ? body.images : [];
    const requestedKeyId = typeof body.keyId === 'string' ? body.keyId : null;

    if (!message && images.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Message or reference image is required.' },
        { status: 400 }
      );
    }

    // Resolve the user's BYOK key (explicitly requested or default)
    let keyRow: typeof byokKeys.$inferSelect | undefined;
    if (requestedKeyId) {
      const [found] = await db
        .select()
        .from(byokKeys)
        .where(and(eq(byokKeys.id, requestedKeyId), eq(byokKeys.userId, session.user.id)))
        .limit(1);
      keyRow = found;
    } else {
      const [defaultKey] = await db
        .select()
        .from(byokKeys)
        .where(eq(byokKeys.userId, session.user.id))
        .orderBy(desc(byokKeys.isDefault), desc(byokKeys.createdAt))
        .limit(1);
      keyRow = defaultKey;
    }

    let credentials: {
      provider: string;
      apiKey: string;
      model: string;
      baseUrl?: string;
    } | null = null;

    if (keyRow) {
      credentials = {
        provider: keyRow.provider,
        apiKey: decryptApiKey({
          ciphertext: keyRow.ciphertext,
          iv: keyRow.iv,
          authTag: keyRow.authTag,
          keyVersion: keyRow.keyVersion,
        }),
        model: keyRow.defaultModel,
        baseUrl: keyRow.baseUrl || undefined,
      };
    }

    const plan = await planUserRequest({
      message,
      sceneSummary: body.sceneSummary || {},
      history: Array.isArray(body.history) ? body.history : [],
      enhancePrompt: body.enhancePrompt !== false,
      continuation:
        body.continuation && typeof body.continuation === 'object' ? body.continuation : null,
      images,
      critique: body.critique && typeof body.critique === 'object' ? body.critique : null,
      credentials,
    });

    // Clear plaintext key reference immediately
    credentials = null;

    // Log token usage for observability
    if (keyRow || plan.provider !== 'local') {
      await db.insert(aiUsageLogs).values({
        userId: session.user.id,
        keyId: keyRow?.id ?? null,
        projectId: typeof body.projectId === 'string' ? body.projectId : null,
        provider: plan.provider,
        model: plan.model,
        promptTokens: Number(plan.usage?.promptTokens || 0),
        completionTokens: Number(plan.usage?.completionTokens || 0),
        toolCallsCount: Array.isArray(plan.toolCalls) ? plan.toolCalls.length : 0,
      });
    }

    return NextResponse.json({ success: true, ...plan });
  } catch (err) {
    const error = err instanceof Error ? err.message : 'AI planning request failed.';
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
