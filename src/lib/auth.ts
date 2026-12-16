import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { db, workspaces, workspaceMembers } from '@/db';
import * as schema from '@/db/schema';
import crypto from 'node:crypto';

function slugifyWorkspace(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'studio';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

const extraTrustedOrigins = (process.env.TRUSTED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const dynamicVercelOrigins = [
  process.env.NEXT_PUBLIC_APP_URL,
  process.env.BETTER_AUTH_URL,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : null,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : null,
].filter((v): v is string => Boolean(v));

export const auth = betterAuth({
  trustedOrigins: Array.from(
    new Set([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'https://*.ngrok-free.app',
      'https://*.ngrok-free.dev',
      'https://*.ngrok.io',
      'https://*.ngrok.app',
      'https://*.trycloudflare.com',
      'https://*.vercel.app',
      ...dynamicVercelOrigins,
      ...extraTrustedOrigins,
    ])
  ),
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {}),
    ...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
      ? {
          github: {
            clientId: process.env.GITHUB_CLIENT_ID,
            clientSecret: process.env.GITHUB_CLIENT_SECRET,
          },
        }
      : {}),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (createdUser) => {
          // Automatically provision a personal Workspace (Forma Hub equivalent)
          const slug = slugifyWorkspace(createdUser.name || createdUser.email.split('@')[0]);
          const [ws] = await db
            .insert(workspaces)
            .values({
              name: `${createdUser.name || 'Personal'}'s Workspace`,
              slug,
              ownerId: createdUser.id,
              isPersonal: true,
            })
            .returning();

          if (ws) {
            await db.insert(workspaceMembers).values({
              workspaceId: ws.id,
              userId: createdUser.id,
              role: 'owner',
            });
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});
