import { NextResponse } from 'next/server';
import { getSiteUrl } from '@/lib/site';

function buildNotFoundResponse(req: Request) {
  const url = new URL(req.url);
  const siteUrl = getSiteUrl();

  return NextResponse.json(
    {
      error: {
        code: 'API_ROUTE_NOT_FOUND',
        message: `No TESSEL API endpoint matches ${req.method} ${url.pathname}.`,
        resolution: `Inspect the full OpenAPI 3.1 specification at ${siteUrl}/openapi.json or read ${siteUrl}/docs.`,
      },
    },
    { status: 404 }
  );
}

export const GET = buildNotFoundResponse;
export const POST = buildNotFoundResponse;
export const PUT = buildNotFoundResponse;
export const PATCH = buildNotFoundResponse;
export const DELETE = buildNotFoundResponse;
