import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from '@/lib/session';
import { getStorageAdapter } from '@/lib/storage';

const checkSchema = z.object({
  hashes: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(200),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const raw = await req.json();
  const parsed = checkSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid hash list.' }, { status: 400 });
  }

  const adapter = getStorageAdapter();
  const existing = await adapter.hasBlobs(parsed.data.hashes);
  const missing = parsed.data.hashes.filter((h) => !existing.has(h));

  return NextResponse.json({ missing, existingCount: existing.size });
}
