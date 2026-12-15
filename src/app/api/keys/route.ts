import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, byokKeys, workspaces } from '@/db';
import { getServerSession } from '@/lib/session';
import { encryptApiKey } from '@/lib/crypto/byokVault';

const createKeySchema = z.object({
  label: z.string().trim().min(1).max(80),
  provider: z.enum(['openai', 'gemini', 'anthropic', 'openrouter', 'custom']),
  apiKey: z.string().trim().min(6).max(512),
  defaultModel: z.string().trim().min(1).max(120),
  baseUrl: z.string().trim().url().optional().or(z.literal('')),
  isDefault: z.boolean().optional(),
});

const patchKeySchema = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(1).max(80).optional(),
  defaultModel: z.string().trim().min(1).max(120).optional(),
  baseUrl: z.string().trim().url().optional().or(z.literal('')),
  isDefault: z.boolean().optional(),
});

function toSafeKey(row: typeof byokKeys.$inferSelect) {
  return {
    id: row.id,
    label: row.label,
    provider: row.provider,
    baseUrl: row.baseUrl,
    defaultModel: row.defaultModel,
    keyLast4: row.keyLast4,
    isDefault: row.isDefault,
    status: row.status,
    lastTestedAt: row.lastTestedAt,
    createdAt: row.createdAt,
  };
}

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(byokKeys)
    .where(eq(byokKeys.userId, session.user.id))
    .orderBy(desc(byokKeys.isDefault), desc(byokKeys.createdAt));

  return NextResponse.json({ keys: rows.map(toSafeKey) });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const raw = await req.json();
    const parsed = createKeySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid payload' },
        { status: 400 }
      );
    }

    const { label, provider, apiKey, defaultModel, baseUrl, isDefault } = parsed.data;
    const encrypted = encryptApiKey(apiKey);

    // Find user's personal workspace (if present)
    const [personalWs] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.ownerId, session.user.id), eq(workspaces.isPersonal, true)))
      .limit(1);

    // Check if user has any existing keys; first key automatically becomes default
    const existing = await db
      .select({ id: byokKeys.id })
      .from(byokKeys)
      .where(eq(byokKeys.userId, session.user.id));

    const makeDefault = Boolean(isDefault) || existing.length === 0;

    if (makeDefault && existing.length > 0) {
      await db
        .update(byokKeys)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(byokKeys.userId, session.user.id));
    }

    const [created] = await db
      .insert(byokKeys)
      .values({
        userId: session.user.id,
        workspaceId: personalWs?.id ?? null,
        label,
        provider,
        baseUrl: baseUrl || null,
        defaultModel,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        keyLast4: encrypted.keyLast4,
        isDefault: makeDefault,
        status: 'untested',
      })
      .returning();

    return NextResponse.json({ key: toSafeKey(created) }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to store BYOK key.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const raw = await req.json();
    const parsed = patchKeySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid payload' },
        { status: 400 }
      );
    }

    const { id, label, defaultModel, baseUrl, isDefault } = parsed.data;

    if (isDefault) {
      await db
        .update(byokKeys)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(byokKeys.userId, session.user.id));
    }

    const updates: Partial<typeof byokKeys.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (label !== undefined) updates.label = label;
    if (defaultModel !== undefined) updates.defaultModel = defaultModel;
    if (baseUrl !== undefined) updates.baseUrl = baseUrl || null;
    if (isDefault !== undefined) updates.isDefault = isDefault;

    const [updated] = await db
      .update(byokKeys)
      .set(updates)
      .where(and(eq(byokKeys.id, id), eq(byokKeys.userId, session.user.id)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'Key not found.' }, { status: 404 });
    }

    return NextResponse.json({ key: toSafeKey(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update key.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing key id.' }, { status: 400 });
  }

  const [deleted] = await db
    .delete(byokKeys)
    .where(and(eq(byokKeys.id, id), eq(byokKeys.userId, session.user.id)))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: 'Key not found.' }, { status: 404 });
  }

  // If the deleted key was default, promote the most recent remaining key
  if (deleted.isDefault) {
    const [nextKey] = await db
      .select()
      .from(byokKeys)
      .where(eq(byokKeys.userId, session.user.id))
      .orderBy(desc(byokKeys.createdAt))
      .limit(1);

    if (nextKey) {
      await db
        .update(byokKeys)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(eq(byokKeys.id, nextKey.id));
    }
  }

  return NextResponse.json({ ok: true });
}
