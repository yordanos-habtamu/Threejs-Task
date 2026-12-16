declare module '@/lib/ai/llmProvider' {
  export interface ByokCredentials {
    provider: string;
    apiKey: string;
    model?: string;
    baseUrl?: string;
  }

  export interface PlanResult {
    provider: string;
    model: string;
    reply: string;
    toolCalls: Array<{ name: string; args: Record<string, unknown> }>;
    validationErrors: string[];
    needsClarification: boolean;
    needsContinuation: boolean;
    usage?: {
      promptTokens: number;
      completionTokens: number;
    };
    enhancement?: {
      mode: string;
      reason: string;
      blueprint: string | null;
      repaired: boolean;
    };
  }

  export function getProviderInfo(credentials?: ByokCredentials | null): {
    provider: string;
    model: string;
    configured: boolean;
  };

  export function testByokCredentials(
    credentials: ByokCredentials
  ): Promise<{ ok: boolean; model?: string; reply?: string; error?: string }>;

  export function planUserRequest(params: {
    message: string;
    sceneSummary?: Record<string, unknown>;
    history?: Array<{ role: string; content: string }>;
    enhancePrompt?: boolean;
    continuation?: Record<string, unknown> | null;
    images?: unknown[];
    critique?: Record<string, unknown> | null;
    credentials?: ByokCredentials | null;
  }): Promise<PlanResult>;
}

declare module '@/engine/shared/toolSchemas' {
  export const TOOL_DEFINITIONS: Array<{
    name: string;
    category: string;
    destructive: boolean;
    description: string;
    parameters: Record<string, unknown>;
  }>;

  export function validateToolArgs(
    name: string,
    args: Record<string, unknown>
  ): { valid: boolean; errors: string[] };
}

declare module '@/engine/ThreeJSEditor' {
  export class ThreeJSEditor {
    api: unknown;
    constructor(options?: { container?: HTMLElement | null });
    dispose(): void;
  }
}
