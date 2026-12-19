import { getSiteUrl } from '@/lib/site';

export const revalidate = 3600;

export async function GET() {
  const siteUrl = getSiteUrl();

  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'TESSEL Public 3D Studio & Model Store API',
      version: '3.0.0',
      description:
        'Machine-readable REST API for querying public 3D models in the TESSEL Community Model Store, checking service health, and fetching agent-ready project chat handoffs.',
      contact: {
        name: 'TESSEL Support',
        url: `${siteUrl}/contact`,
        email: 'support@tessel.studio',
      },
      license: {
        name: 'CC0 / CC-BY (Model Assets)',
        url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      },
    },
    servers: [{ url: siteUrl, description: 'TESSEL Production Server' }],
    paths: {
      '/api/health': {
        get: {
          operationId: 'getServiceHealth',
          summary: 'Check TESSEL service health and available AI tool count',
          description:
            'Returns operational status, active AI provider/model for the current session (or deterministic local planner when unauthenticated), and total validated 3D geometry tools.',
          responses: {
            '200': {
              description: 'Service is healthy',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['status', 'authenticated', 'provider', 'model', 'toolCount'],
                    properties: {
                      status: { type: 'string', example: 'ok' },
                      authenticated: { type: 'boolean' },
                      provider: { type: 'string', example: 'local' },
                      model: { type: 'string', example: 'deterministic-planner-v1' },
                      toolCount: { type: 'integer', example: 24 },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/store/models': {
        get: {
          operationId: 'listStoreModels',
          summary: 'Search and filter public 3D models in the Community Model Store',
          description:
            'Queries public CC0 and CC-BY 3D models published from TESSEL Studio, including triangle/vertex stats, license info, and immutable GLB blob hashes.',
          parameters: [
            {
              name: 'q',
              in: 'query',
              required: false,
              description: 'Full-text keyword filter matching model title or description.',
              schema: { type: 'string', maxLength: 100 },
            },
            {
              name: 'category',
              in: 'query',
              required: false,
              description: 'Filter by model category.',
              schema: {
                type: 'string',
                enum: [
                  'All',
                  'Props',
                  'Architecture',
                  'Characters',
                  'Mechanical',
                  'Sci-Fi',
                  '3D Print',
                  'Other',
                ],
              },
            },
            {
              name: 'sort',
              in: 'query',
              required: false,
              description: 'Sort order for returned models.',
              schema: {
                type: 'string',
                enum: ['newest', 'trending', 'remixes', 'downloads'],
                default: 'newest',
              },
            },
            {
              name: 'limit',
              in: 'query',
              required: false,
              description: 'Maximum number of models to return (1-60).',
              schema: { type: 'integer', minimum: 1, maximum: 60, default: 36 },
            },
          ],
          responses: {
            '200': {
              description: 'List of matching public 3D models',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['models'],
                    properties: {
                      models: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/StoreModel' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/store/models/{slug}': {
        get: {
          operationId: 'getStoreModelBySlug',
          summary: 'Retrieve metadata and mesh stats for a single 3D model',
          description:
            'Returns detailed metadata, author name, GLB blob hash, thumbnail hash, license, and mesh statistics for a published model.',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              description: 'Unique URL slug of the published model.',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Model details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['model', 'likedByMe'],
                    properties: {
                      model: { $ref: '#/components/schemas/StoreModel' },
                      likedByMe: { type: 'boolean' },
                    },
                  },
                },
              },
            },
            '404': {
              description: 'Model not found',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/projects/{id}/chat/export': {
        get: {
          operationId: 'exportProjectChatHandoff',
          summary: 'Export a project AI chat and 3D scene context for another AI agent',
          description:
            'Returns a structured Markdown or JSON handoff bundle containing project metadata, scene object list, latest 3D blueprint, and chronological AI chat transcript.',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              description: 'UUID of the TESSEL project.',
              schema: { type: 'string', format: 'uuid' },
            },
            {
              name: 'format',
              in: 'query',
              required: false,
              description: 'Output format: md (Markdown) or json.',
              schema: { type: 'string', enum: ['md', 'json'], default: 'md' },
            },
            {
              name: 'share',
              in: 'query',
              required: false,
              description: 'Read-only project share token for unauthenticated agent access.',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Agent handoff bundle',
              content: {
                'text/markdown': { schema: { type: 'string' } },
                'application/json': { schema: { type: 'object' } },
              },
            },
            '404': {
              description: 'Project not found or invalid share token',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        StoreModel: {
          type: 'object',
          required: ['id', 'slug', 'title', 'category', 'license', 'glbBlobHash'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            slug: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string', nullable: true },
            category: { type: 'string' },
            license: { type: 'string', enum: ['CC0', 'CC-BY'] },
            glbBlobHash: { type: 'string', description: 'SHA-256 hash served at /api/blobs/{hash}' },
            thumbnailHash: { type: 'string', nullable: true },
            likesCount: { type: 'integer' },
            downloadsCount: { type: 'integer' },
            remixCount: { type: 'integer' },
            authorName: { type: 'string' },
            meshStats: {
              type: 'object',
              properties: {
                triangles: { type: 'integer' },
                vertices: { type: 'integer' },
                objectCount: { type: 'integer' },
              },
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string', example: 'NOT_FOUND' },
                message: { type: 'string' },
                resolution: { type: 'string' },
              },
            },
          },
        },
      },
    },
  };

  return new Response(JSON.stringify(spec, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/openapi+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
