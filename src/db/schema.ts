import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  uuid,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// ============================================================================
// Better Auth Core Tables
// ============================================================================

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  username: text('username').unique(),
  bio: text('bio'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================================
// Multi-Tenant Workspaces (Forma Hub Equivalent)
// ============================================================================

export const workspaces = pgTable('workspaces', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  isPersonal: boolean('is_personal').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('owner'), // 'owner' | 'admin' | 'member'
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('workspace_members_ws_user_idx').on(table.workspaceId, table.userId),
  ]
);

// ============================================================================
// Enterprise BYOK (Bring Your Own Key) Vault
// ============================================================================

export const byokKeys = pgTable(
  'byok_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, {
      onDelete: 'cascade',
    }),
    label: text('label').notNull(),
    provider: text('provider').notNull(), // 'openai' | 'gemini' | 'anthropic' | 'openrouter' | 'custom'
    baseUrl: text('base_url'),
    defaultModel: text('default_model').notNull(),
    // AES-256-GCM encrypted payload (base64 encoded)
    ciphertext: text('ciphertext').notNull(),
    iv: text('iv').notNull(),
    authTag: text('auth_tag').notNull(),
    keyVersion: integer('key_version').notNull().default(1),
    keyLast4: text('key_last4').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    status: text('status').notNull().default('untested'), // 'untested' | 'active' | 'invalid'
    lastTestedAt: timestamp('last_tested_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('byok_keys_user_idx').on(table.userId)]
);

export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    keyId: uuid('key_id').references(() => byokKeys.id, { onDelete: 'set null' }),
    projectId: uuid('project_id'), // FK attached in Phase 2
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    toolCallsCount: integer('tool_calls_count').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('ai_usage_logs_user_idx').on(table.userId)]
);

// ============================================================================
// Phase 2: Long-Lived Projects, Proposals, Revisions & Content-Addressed Blobs
// ============================================================================

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, {
      onDelete: 'cascade',
    }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').default(''),
    thumbnailHash: text('thumbnail_hash'),
    activeProposalId: uuid('active_proposal_id'),
    shareMode: text('share_mode').notNull().default('private'), // 'private' | 'link_view'
    shareToken: text('share_token').unique(),
    objectCount: integer('object_count').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('projects_owner_idx').on(table.ownerId),
    index('projects_share_token_idx').on(table.shareToken),
  ]
);

export const projectMembers = pgTable(
  'project_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('editor'), // 'owner' | 'editor' | 'viewer'
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('project_members_proj_user_idx').on(table.projectId, table.userId),
  ]
);

export const proposals = pgTable(
  'proposals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull().default('Main'),
    headRevisionId: uuid('head_revision_id'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('proposals_project_idx').on(table.projectId)]
);

export const revisions = pgTable(
  'revisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    proposalId: uuid('proposal_id')
      .notNull()
      .references(() => proposals.id, { onDelete: 'cascade' }),
    parentRevisionId: uuid('parent_revision_id'),
    versionNumber: integer('version_number').notNull().default(1),
    label: text('label'), // null for autosaves, named string for user checkpoints
    isCheckpoint: boolean('is_checkpoint').notNull().default(false),
    sceneManifest: jsonb('scene_manifest').notNull(),
    blobHashes: text('blob_hashes').array().notNull().default([]),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('revisions_proposal_idx').on(table.proposalId)]
);

export const geometryBlobs = pgTable('geometry_blobs', {
  sha256: text('sha256').primaryKey(),
  storageKey: text('storage_key').notNull(),
  contentType: text('content_type').notNull().default('model/gltf-binary'),
  format: text('format').notNull().default('glb'), // 'glb' | 'png'
  byteSize: integer('byte_size').notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// Phase 3: Community Model Store (Public + Unlisted Models & Likes)
// ============================================================================

export const storeModels = pgTable(
  'store_models',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sourceProjectId: uuid('source_project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    remixedFromId: uuid('remixed_from_id'),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').default(''),
    category: text('category').notNull().default('Props'),
    tags: text('tags').array().notNull().default([]),
    license: text('license').notNull().default('CC0'), // 'CC0' | 'CC-BY'
    visibility: text('visibility').notNull().default('public'), // 'public' | 'unlisted'
    glbBlobHash: text('glb_blob_hash').notNull(),
    thumbnailHash: text('thumbnail_hash'),
    sceneManifest: jsonb('scene_manifest'),
    meshStats: jsonb('mesh_stats').notNull().default({}),
    likesCount: integer('likes_count').notNull().default(0),
    downloadsCount: integer('downloads_count').notNull().default(0),
    remixCount: integer('remix_count').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('store_models_author_idx').on(table.authorId),
    index('store_models_category_idx').on(table.category),
    index('store_models_visibility_idx').on(table.visibility),
  ]
);

export const storeLikes = pgTable(
  'store_likes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    modelId: uuid('model_id')
      .notNull()
      .references(() => storeModels.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.modelId] })]
);

// ============================================================================
// Persistent, Token-Optimized Project AI Chat History & Agent Handoff
// ============================================================================

export const projectChatMessages = pgTable(
  'project_chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    role: text('role').notNull(), // 'user' | 'assistant'
    content: text('content').notNull(),
    blueprint: text('blueprint'),
    actionsSummary: jsonb('actions_summary').notNull().default([]),
    provider: text('provider'),
    model: text('model'),
    imageCount: integer('image_count').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('project_chat_messages_project_idx').on(table.projectId)]
);
