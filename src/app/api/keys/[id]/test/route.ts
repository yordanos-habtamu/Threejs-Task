import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, byokKeys } from '@/db';
import { getServerSession } from '@/lib/session';
import { decryptApiKey } from '@/lib/crypto/byokVault';
import { testByokCredentials } from '@/lib/ai/llmProvider';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;

  const [row] = await db
    .select()
    .from(byokKeys)
    .where(and(eq(byokKeys.id, id), eq(byokKeys.userId, session.user.id)))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: 'Key not found.' }, { status: 404 });
  }

  try {
    const plaintextKey = decryptApiKey({
      ciphertext: row.ciphertext,
      iv: row.iv,
      authTag: row.authTag,
      keyVersion: row.keyVersion,
    });

    const result = await testByokCredentials({
      provider: row.provider,
      apiKey: plaintextKey,
      model: row.defaultModel,
      baseUrl: row.baseUrl || undefined,
    });

    await db
      .update(byokKeys)
      .set({
        status: result.ok ? 'active' : 'invalid',
        lastTestedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(byokKeys.id, row.id));

    return NextResponse.json({
      ok: result.ok,
      status: result.ok ? 'active' : 'invalid',
      model: row.defaultModel,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection test failed.';
    await db
      .update(byokKeys)
      .set({
        status: 'invalid',
        lastTestedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(byokKeys.id, row.id));

    return NextResponse.json(
      { ok: false, status: 'invalid', error: message },
      { status: 400 }
    );
  }
}
