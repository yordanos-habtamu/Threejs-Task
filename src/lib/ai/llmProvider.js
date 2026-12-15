import { TOOL_DEFINITIONS, validateToolArgs } from '../../engine/shared/toolSchemas.js';
import {
  ART_DIRECTOR_SYSTEM_PROMPT,
  VISION_ART_DIRECTOR_SYSTEM_PROMPT,
  EXECUTOR_SYSTEM_PROMPT,
  classifyPromptIntent,
  buildArtDirectorPrompt,
  buildVisionArtDirectorPrompt,
  buildExecutorUserMessage,
  buildValidationRepairMessage,
  buildContinuationMessage,
  buildVisualCritiqueMessage,
  detectNeedsContinuation,
  stripControlTags
} from './promptEnhancer.js';

const COLOR_MAP = {
  red: '#ef4444',
  crimson: '#dc2626',
  blue: '#3b82f6',
  cyan: '#06b6d4',
  green: '#22c55e',
  emerald: '#10b981',
  yellow: '#eab308',
  gold: '#f5c542',
  orange: '#f97316',
  purple: '#a855f7',
  violet: '#8b5cf6',
  pink: '#ec4899',
  white: '#f4f4f5',
  black: '#18181b',
  gray: '#71717a',
  grey: '#71717a',
  silver: '#d4d4d8',
  copper: '#b87333'
};

const MATERIAL_PRESETS = [
  'gold',
  'silver',
  'copper',
  'glass',
  'plastic',
  'rubber',
  'wood',
  'concrete'
];

const LIGHTING_PRESETS = ['studio', 'daylight', 'sunset', 'night', 'softbox', 'dramatic'];

/**
 * Resolves the active LLM provider from per-request BYOK credentials.
 * Falls back to the built-in deterministic local planner when no key is configured.
 * Never exposes API keys to the frontend.
 */
export function resolveProviderInfo(credentials = null) {
  if (!credentials || !credentials.apiKey) {
    return {
      provider: 'local',
      protocol: 'local',
      model: 'deterministic-planner-v1',
      apiKey: null,
      configured: true
    };
  }

  const provider = String(credentials.provider || '').trim().toLowerCase();
  const apiKey = String(credentials.apiKey).trim();

  if (provider === 'openai' || provider === 'openrouter' || provider === 'custom') {
    const defaultBase =
      provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1'
        : 'https://api.openai.com/v1';
    const defaultModel =
      provider === 'openrouter' ? 'openai/gpt-4o-mini' : 'gpt-4o-mini';
    return {
      provider,
      protocol: 'openai',
      model: credentials.model || defaultModel,
      baseUrl: (credentials.baseUrl || defaultBase).replace(/\/$/, ''),
      apiKey,
      configured: true
    };
  }

  if (provider === 'gemini') {
    return {
      provider: 'gemini',
      protocol: 'gemini',
      model: credentials.model || 'gemini-2.5-flash',
      apiKey,
      configured: true
    };
  }

  if (provider === 'anthropic') {
    return {
      provider: 'anthropic',
      protocol: 'anthropic',
      model: credentials.model || 'claude-3-5-sonnet-latest',
      apiKey,
      configured: true
    };
  }

  return {
    provider: 'local',
    protocol: 'local',
    model: 'deterministic-planner-v1',
    apiKey: null,
    configured: true
  };
}

export function getProviderInfo(credentials = null) {
  const info = resolveProviderInfo(credentials);
  return {
    provider: info.provider,
    model: info.model,
    configured: info.configured
  };
}

/**
 * Performs a minimal-token live validation call to verify a BYOK key works.
 */
export async function testByokCredentials(credentials) {
  const info = resolveProviderInfo(credentials);
  if (info.protocol === 'local') {
    return { ok: false, error: 'Unsupported provider or missing API key.' };
  }

  const text = await callTextCompletion(
    info,
    'You are a connection verifier. Reply with the single word OK.',
    'Reply OK.',
    [],
    []
  );
  return { ok: true, model: info.model, reply: text.slice(0, 60) };
}

/**
 * Validates AI-generated tool calls against shared/toolSchemas.js.
 */
function filterAndValidateToolCalls(rawCalls) {
  const validCalls = [];
  const validationErrors = [];

  for (const call of rawCalls || []) {
    const name = call?.name;
    const args = call?.args && typeof call.args === 'object' ? call.args : {};
    const check = validateToolArgs(name, args);
    if (check.valid) {
      validCalls.push({ name, args });
    } else {
      validationErrors.push(`${name || 'unknown'}: ${check.errors.join(' ')}`);
    }
  }

  return { validCalls, validationErrors };
}

// ===========================================================================
// Cloud LLM Providers (OpenAI, Gemini, Anthropic)
// ===========================================================================

function normalizeHistory(history, currentMessage) {
  const list = Array.isArray(history) ? history.slice(-8) : [];
  // Avoid duplicating the current user message if the client already pushed it to history
  if (
    list.length > 0 &&
    list[list.length - 1].role === 'user' &&
    String(list[list.length - 1].content || '').trim() === String(currentMessage || '').trim()
  ) {
    list.pop();
  }
  return list;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/**
 * Validates and normalizes incoming base64/dataUrl image payloads for multimodal LLMs.
 * @param {Array<{ dataUrl?: string, base64?: string, mimeType?: string, name?: string }>} rawImages
 * @returns {Array<{ mimeType: string, base64: string, name: string }>}
 */
function normalizeImages(rawImages) {
  if (!Array.isArray(rawImages) || rawImages.length === 0) return [];
  const out = [];

  for (const item of rawImages.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    let mimeType = typeof item.mimeType === 'string' ? item.mimeType.trim().toLowerCase() : '';
    let base64 = typeof item.base64 === 'string' ? item.base64.trim() : '';

    if (typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:')) {
      const match = item.dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (match) {
        mimeType = match[1].trim().toLowerCase();
        base64 = match[2].trim();
      }
    } else if (base64.startsWith('data:')) {
      const match = base64.match(/^data:([^;]+);base64,(.+)$/s);
      if (match) {
        mimeType = match[1].trim().toLowerCase();
        base64 = match[2].trim();
      }
    }

    if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) continue;
    if (!base64 || base64.length < 32) continue;

    out.push({
      mimeType,
      base64,
      name: typeof item.name === 'string' ? item.name.slice(0, 80) : `image_${out.length + 1}`
    });
  }

  return out;
}

function buildOpenAIUserContent(text, images = []) {
  if (!images || images.length === 0) return text;
  return [
    { type: 'text', text },
    ...images.map(img => ({
      type: 'image_url',
      image_url: {
        url: `data:${img.mimeType};base64,${img.base64}`,
        detail: 'high'
      }
    }))
  ];
}

function buildGeminiUserParts(text, images = []) {
  const parts = [{ text }];
  for (const img of images || []) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64
      }
    });
  }
  return parts;
}

function buildAnthropicUserContent(text, images = []) {
  if (!images || images.length === 0) return text;
  return [
    ...images.map(img => ({
      type: 'image',
      source: {
        type: 'base64',
        media_type: img.mimeType,
        data: img.base64
      }
    })),
    { type: 'text', text }
  ];
}

/**
 * Text/multimodal completion using the exact same configured model (no tools attached).
 * Used by Pass 1 (3D Art-Director / Vision Blueprint enhancer).
 */
async function callTextCompletion(info, systemPrompt, userPrompt, history = [], images = []) {
  if (info.protocol === 'openai') {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      { role: 'user', content: buildOpenAIUserContent(userPrompt, images) }
    ];

    const resp = await fetch(`${info.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${info.apiKey}`
      },
      body: JSON.stringify({
        model: info.model,
        messages,
        temperature: 0.35
      })
    });

    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`OpenAI API error (${resp.status}): ${txt.slice(0, 240)}`);
    }

    const data = await resp.json();
    return String(data.choices?.[0]?.message?.content || '').trim();
  }

  if (info.protocol === 'gemini') {
    const contents = [
      ...history.map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }]
      })),
      { role: 'user', parts: buildGeminiUserParts(userPrompt, images) }
    ];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(info.model)}:generateContent?key=${encodeURIComponent(info.apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.35 }
      })
    });

    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Gemini API error (${resp.status}): ${txt.slice(0, 240)}`);
    }

    const data = await resp.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    return parts
      .filter(p => p.text)
      .map(p => p.text)
      .join('\n')
      .trim();
  }

  if (info.protocol === 'anthropic') {
    const messages = [
      ...history.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      { role: 'user', content: buildAnthropicUserContent(userPrompt, images) }
    ];

    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': info.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: info.model,
        max_tokens: images.length > 0 ? 2400 : 1400,
        system: systemPrompt,
        messages
      })
    });

    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Anthropic API error (${resp.status}): ${txt.slice(0, 240)}`);
    }

    const data = await resp.json();
    return (data.content || [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('\n')
      .trim();
  }

  return '';
}

async function callOpenAI(info, executorUserMessage, history, images = []) {
  const tools = TOOL_DEFINITIONS.map(t => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters
    }
  }));

  const messages = [
    { role: 'system', content: EXECUTOR_SYSTEM_PROMPT },
    ...history.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '')
    })),
    { role: 'user', content: buildOpenAIUserContent(executorUserMessage, images) }
  ];

    const resp = await fetch(`${info.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${info.apiKey}`
    },
    body: JSON.stringify({
      model: info.model,
      messages,
      tools,
      tool_choice: 'auto',
      temperature: 0.15
    })
  });

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`OpenAI API error (${resp.status}): ${txt.slice(0, 240)}`);
  }

  const data = await resp.json();
  const choice = data.choices?.[0]?.message || {};
  const rawCalls = (choice.tool_calls || []).map(tc => {
    let parsedArgs = {};
    try {
      parsedArgs = JSON.parse(tc.function?.arguments || '{}');
    } catch {
      parsedArgs = {};
    }
    return { name: tc.function?.name, args: parsedArgs };
  });

  return {
    reply: choice.content || '',
    rawCalls,
    usage: {
      promptTokens: Number(data.usage?.prompt_tokens || 0),
      completionTokens: Number(data.usage?.completion_tokens || 0)
    }
  };
}

/**
 * Converts our JSON Schema subset into Gemini REST API's OpenAPI-3.0 Schema subset.
 * Gemini rejects `additionalProperties`, `pattern`, numeric `enum`, and empty `properties: {}`.
 */
function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object') return undefined;

  const out = {};
  if (schema.type) out.type = schema.type.toUpperCase();
  if (schema.description) out.description = schema.description;

  // Gemini enum only supports string values
  if (Array.isArray(schema.enum) && schema.type === 'string') {
    out.enum = schema.enum;
  }

  if (schema.type === 'array' && schema.items) {
    out.items = sanitizeSchemaForGemini(schema.items);
  }

  if (schema.type === 'object' && schema.properties) {
    const entries = Object.entries(schema.properties);
    if (entries.length > 0) {
      out.properties = {};
      for (const [k, v] of entries) {
        out.properties[k] = sanitizeSchemaForGemini(v);
      }
      if (Array.isArray(schema.required) && schema.required.length > 0) {
        out.required = schema.required;
      }
    }
  }

  return out;
}

async function callGemini(info, executorUserMessage, history, images = []) {
  const functionDeclarations = TOOL_DEFINITIONS.map(t => {
    const decl = {
      name: t.name,
      description: t.description
    };
    const cleaned = sanitizeSchemaForGemini(t.parameters);
    if (cleaned && cleaned.properties && Object.keys(cleaned.properties).length > 0) {
      decl.parameters = cleaned;
    }
    return decl;
  });

  const contents = [
    ...history.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }]
    })),
    {
      role: 'user',
      parts: buildGeminiUserParts(executorUserMessage, images)
    }
  ];

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(info.model)}:generateContent?key=${encodeURIComponent(info.apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: EXECUTOR_SYSTEM_PROMPT }] },
      contents,
      tools: [{ functionDeclarations }],
      generationConfig: { temperature: 0.15 }
    })
  });

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Gemini API error (${resp.status}): ${txt.slice(0, 240)}`);
  }

  const data = await resp.json();
  const parts = data.candidates?.[0]?.content?.parts || [];
  const textParts = [];
  const rawCalls = [];

  for (const p of parts) {
    if (p.text) textParts.push(p.text);
    if (p.functionCall) {
      rawCalls.push({
        name: p.functionCall.name,
        args: p.functionCall.args || {}
      });
    }
  }

  return {
    reply: textParts.join('\n').trim(),
    rawCalls,
    usage: {
      promptTokens: Number(data.usageMetadata?.promptTokenCount || 0),
      completionTokens: Number(data.usageMetadata?.candidatesTokenCount || 0)
    }
  };
}

async function callAnthropic(info, executorUserMessage, history, images = []) {
  const tools = TOOL_DEFINITIONS.map(t => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters
  }));

  const messages = [
    ...history.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '')
    })),
    {
      role: 'user',
      content: buildAnthropicUserContent(executorUserMessage, images)
    }
  ];

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': info.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: info.model,
      max_tokens: 4096,
      system: EXECUTOR_SYSTEM_PROMPT,
      tools,
      messages
    })
  });

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Anthropic API error (${resp.status}): ${txt.slice(0, 240)}`);
  }

  const data = await resp.json();
  const textParts = [];
  const rawCalls = [];
  for (const block of data.content || []) {
    if (block.type === 'text') textParts.push(block.text);
    if (block.type === 'tool_use') {
      rawCalls.push({ name: block.name, args: block.input || {} });
    }
  }

  return {
    reply: textParts.join('\n').trim(),
    rawCalls,
    usage: {
      promptTokens: Number(data.usage?.input_tokens || 0),
      completionTokens: Number(data.usage?.output_tokens || 0)
    }
  };
}

async function callToolPlanner(info, executorUserMessage, history, images = []) {
  if (info.protocol === 'openai') {
    return callOpenAI(info, executorUserMessage, history, images);
  }
  if (info.protocol === 'gemini') {
    return callGemini(info, executorUserMessage, history, images);
  }
  if (info.protocol === 'anthropic') {
    return callAnthropic(info, executorUserMessage, history, images);
  }
  return { reply: '', rawCalls: [], usage: { promptTokens: 0, completionTokens: 0 } };
}

// ===========================================================================
// Built-In Deterministic Natural-Language Planner (Offline / No-API-Key Mode)
// ===========================================================================

function findObjectInSummary(summary, token) {
  const objects = summary?.objects || [];
  if (!token) return null;
  const lower = token.toLowerCase().trim();
  const alias = lower === 'cube' ? 'box' : lower;

  // Exact name match
  const byName = objects.find(o => o.name.toLowerCase() === lower);
  if (byName) return byName;

  // Type match (prefer most recently created)
  const byType = objects.filter(o => o.type.toLowerCase() === alias);
  if (byType.length > 0) return byType[byType.length - 1];

  // Partial name match
  const partial = objects.find(o => o.name.toLowerCase().includes(lower));
  return partial || null;
}

function resolveTargetFromText(lower, summary) {
  const objects = summary?.objects || [];
  const selectedIds = summary?.selectedIds || [];

  // Explicit named objects
  for (const obj of objects) {
    if (lower.includes(obj.name.toLowerCase())) return obj;
  }
  // Type keywords
  for (const [kw, type] of [
    ['cube', 'box'],
    ['box', 'box'],
    ['sphere', 'sphere'],
    ['cylinder', 'cylinder'],
    ['group', 'group']
  ]) {
    if (new RegExp(`\\b${kw}\\b`).test(lower)) {
      const match = findObjectInSummary(summary, type);
      if (match) return match;
    }
  }
  // "the result" / "the object" / "it"
  if (selectedIds.length === 1) {
    return objects.find(o => o.id === selectedIds[0]) || null;
  }
  if (objects.length === 1) {
    return objects[0];
  }
  return null;
}

function extractColorHex(lower) {
  const hexMatch = lower.match(/#[0-9a-f]{6}\b/i);
  if (hexMatch) return hexMatch[0].toLowerCase();
  for (const [name, hex] of Object.entries(COLOR_MAP)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      return hex;
    }
  }
  return null;
}

function runLocalPlanner(message, sceneSummary) {
  const trimmed = String(message || '').trim();
  const lower = trimmed.toLowerCase();
  const objects = sceneSummary?.objects || [];
  const selectedIds = sceneSummary?.selectedIds || [];
  const rawCalls = [];

  // 1. Scene query
  if (
    /\b(what(?:'s| is) in the scene|scene summary|list (all )?objects|describe the scene|inspect scene)\b/.test(
      lower
    )
  ) {
    rawCalls.push({ name: 'get_scene_summary', args: {} });
    return { reply: 'Inspecting the current scene.', rawCalls, needsClarification: false };
  }

  // 2. Save project
  const saveMatch = trimmed.match(/save(?:\s+the)?\s+(?:project|scene)(?:\s+as\s+["']?([^"'.!?]+)["']?)?/i);
  if (saveMatch) {
    const name = (saveMatch[1] || 'My 3D Project').trim();
    rawCalls.push({ name: 'save_project', args: { name } });
    return { reply: `Saving project as "${name}".`, rawCalls, needsClarification: false };
  }

  // 3. Delete objects (including bulk / all confirmation trigger)
  if (/\b(delete|remove|clear)\b/.test(lower)) {
    if (/\b(all|everything|entire scene|both)\b/.test(lower)) {
      if (objects.length === 0) {
        return { reply: 'The scene is already empty.', rawCalls: [], needsClarification: false };
      }
      if (/\bboth\b/.test(lower) && objects.length >= 2) {
        const lastTwo = objects.slice(-2).map(o => o.id);
        rawCalls.push({ name: 'delete_object', args: { ids: lastTwo } });
      } else {
        rawCalls.push({ name: 'delete_object', args: { all: true } });
      }
      return { reply: 'Preparing to delete the requested objects.', rawCalls, needsClarification: false };
    }
    if (/\blight\b/.test(lower)) {
      const lights = sceneSummary?.lights || [];
      if (lights.length > 0) {
        rawCalls.push({ name: 'delete_light', args: { id: lights[lights.length - 1].id } });
        return { reply: 'Deleting the light.', rawCalls, needsClarification: false };
      }
    }
    const target = resolveTargetFromText(lower, sceneSummary);
    if (!target) {
      return {
        reply: 'Which object would you like me to delete? Please specify its name or select it first.',
        rawCalls: [],
        needsClarification: true
      };
    }
    rawCalls.push({ name: 'delete_object', args: { id: target.id } });
    return { reply: `Deleting ${target.name}.`, rawCalls, needsClarification: false };
  }

  // 4. Create light
  if (/\b(add|create)\b/.test(lower) && /\b(light|spotlight|spot|directional|point|ambient|hemisphere)\b/.test(lower)) {
    let type = 'point';
    if (/\b(spot|spotlight)\b/.test(lower)) type = 'spot';
    else if (/\bdirectional\b/.test(lower)) type = 'directional';
    else if (/\bambient\b/.test(lower)) type = 'ambient';
    else if (/\bhemisphere\b/.test(lower)) type = 'hemisphere';

    const args = { type };
    const color = extractColorHex(lower);
    if (color) args.color = color;
    const intMatch = lower.match(/intensity\s*(?:to\s*)?(\d+(?:\.\d+)?)/);
    if (intMatch) args.intensity = Number(intMatch[1]);

    if (/\babove\b/.test(lower)) {
      const refObj = resolveTargetFromText(lower, sceneSummary) || objects[objects.length - 1];
      if (refObj) {
        const cx = refObj.position?.x ?? 0;
        const topY = refObj.bounds?.max?.y ?? (refObj.position?.y ?? 0) + 1;
        const cz = refObj.position?.z ?? 0;
        args.position = { x: cx, y: Number((topY + 4).toFixed(2)), z: cz };
        if (type === 'spot' || type === 'directional') {
          args.target = { x: cx, y: refObj.position?.y ?? 0, z: cz };
        }
      } else {
        args.position = { x: 0, y: 6, z: 0 };
      }
    }
    rawCalls.push({ name: 'create_light', args });
    return { reply: `Adding a ${type} light.`, rawCalls, needsClarification: false };
  }

  // 5. Update light
  if (/\b(update|change|set|make)\b/.test(lower) && /\b(light|spotlight)\b/.test(lower)) {
    const lights = sceneSummary?.lights || [];
    const spotMatch = lights.find(l => lower.includes(l.type) || lower.includes(l.name.toLowerCase()));
    const targetLight = spotMatch || lights[lights.length - 1];
    if (!targetLight) {
      return { reply: 'There are no lights to update in the scene.', rawCalls: [], needsClarification: false };
    }
    const args = { id: targetLight.id };
    const intMatch = lower.match(/intensity\s*(?:to\s*)?(\d+(?:\.\d+)?)/);
    if (intMatch) args.intensity = Number(intMatch[1]);
    const color = extractColorHex(lower);
    if (color) args.color = color;
    rawCalls.push({ name: 'update_light', args });
    return { reply: `Updating ${targetLight.name}.`, rawCalls, needsClarification: false };
  }

  // 6. Environment / Lighting preset
  for (const preset of LIGHTING_PRESETS) {
    if (new RegExp(`\\b${preset}\\b`).test(lower) && /\b(light|lighting|environment|preset|scene|mood|sky)\b/.test(lower)) {
      rawCalls.push({ name: 'set_environment', args: { preset } });
      return { reply: `Applying "${preset}" lighting preset.`, rawCalls, needsClarification: false };
    }
  }

  // 7. Create primitive object(s) (supports multi-object like "Create a cube and a sphere")
  if (
    /\b(create|add|spawn|make)\b/.test(lower) &&
    /\b(cube|box|sphere|cylinder|cone|pyramid|torus\s*knot|torus|donut|icosphere|icosahedron|capsule|group)\b/.test(
      lower
    )
  ) {
    const color = extractColorHex(lower);
    const matches = [
      ...lower.matchAll(
        /\b(torus\s*knot|cube|box|sphere|cylinder|cone|pyramid|torus|donut|icosphere|icosahedron|capsule|group)\b/g
      )
    ];
    const normalizeType = raw => {
      const cleaned = raw.replace(/\s+/g, '');
      if (cleaned === 'cube') return 'box';
      if (cleaned === 'donut') return 'torus';
      if (cleaned === 'icosphere') return 'icosahedron';
      if (cleaned === 'torusknot') return 'torusKnot';
      return cleaned;
    };
    const types = matches.map(m => normalizeType(m[1]));
    const posMatch = lower.match(/at\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/);

    types.forEach((type, idx) => {
      const args = { type };
      if (color) args.color = color;
      if (posMatch && idx === 0) {
        args.position = {
          x: Number(posMatch[1]),
          y: Number(posMatch[2]),
          z: Number(posMatch[3])
        };
      } else {
        // Place neatly near origin with slight offset when creating multiple objects
        args.position = { x: idx * 1.2, y: 1, z: 0 };
      }
      rawCalls.push({ name: 'create_object', args });
    });

    return {
      reply: `Creating ${types.join(' and ')}.`,
      rawCalls,
      needsClarification: false
    };
  }

  // 8. Select + Boolean Union / Subtract / Intersect
  if (/\b(merge|combine)\b/.test(lower) || /\b(boolean\s+union|union\s+(?:the|both|all))\b/.test(lower)) {
    let ids = selectedIds.length >= 2 ? selectedIds : objects.slice(-2).map(o => o.id);
    if (/\bselect\b/.test(lower) && ids.length >= 2) {
      rawCalls.push({ name: 'select_objects', args: { ids } });
    }
    if (ids.length < 2) {
      return {
        reply: 'Boolean Union requires at least two mesh objects in the scene.',
        rawCalls: [],
        needsClarification: true
      };
    }
    rawCalls.push({ name: 'boolean_union', args: { ids } });
    return { reply: 'Merging objects with Boolean Union.', rawCalls, needsClarification: false };
  }

  if (/\b(subtract|carve|cut)\b/.test(lower)) {
    const fromMatch = lower.match(/(?:subtract|cut)\s+(?:the\s+)?(\w+)\s+from\s+(?:the\s+)?(\w+)/);
    let target = null;
    let cutter = null;
    if (fromMatch) {
      cutter = findObjectInSummary(sceneSummary, fromMatch[1]);
      target = findObjectInSummary(sceneSummary, fromMatch[2]);
    } else if (selectedIds.length >= 2) {
      target = objects.find(o => o.id === selectedIds[0]);
      cutter = objects.find(o => o.id === selectedIds[1]);
    } else if (objects.length >= 2) {
      target = objects[0];
      cutter = objects[1];
    }
    if (!target || !cutter) {
      return {
        reply: 'Please specify which object to subtract from which (or select at least two objects).',
        rawCalls: [],
        needsClarification: true
      };
    }
    rawCalls.push({ name: 'boolean_subtract', args: { targetId: target.id, cutterIds: [cutter.id] } });
    return { reply: `Subtracting ${cutter.name} from ${target.name}.`, rawCalls, needsClarification: false };
  }

  if (/\bintersect\b/.test(lower)) {
    const ids = selectedIds.length >= 2 ? selectedIds : objects.slice(-2).map(o => o.id);
    if (ids.length < 2) {
      return {
        reply: 'Boolean Intersection requires at least two mesh objects.',
        rawCalls: [],
        needsClarification: true
      };
    }
    rawCalls.push({ name: 'boolean_intersect', args: { ids } });
    return { reply: 'Computing Boolean Intersection.', rawCalls, needsClarification: false };
  }

  // 9. Subdivide
  if (/\bsubdivide\b/.test(lower)) {
    const target = resolveTargetFromText(lower, sceneSummary);
    if (!target) {
      return {
        reply: 'Which mesh should I subdivide? Please name or select it.',
        rawCalls: [],
        needsClarification: true
      };
    }
    rawCalls.push({ name: 'subdivide_geometry', args: { id: target.id } });
    return { reply: `Subdividing ${target.name}.`, rawCalls, needsClarification: false };
  }

  // 10. Sculpt
  if (/\b(sculpt|inflate|smooth|flatten|pinch|grab)\b/.test(lower)) {
    const target = resolveTargetFromText(lower, sceneSummary);
    if (!target) {
      return {
        reply: 'Which mesh would you like me to sculpt? Please specify its name or select it.',
        rawCalls: [],
        needsClarification: true
      };
    }
    let brush = 'draw';
    for (const b of ['inflate', 'smooth', 'flatten', 'pinch', 'grab', 'draw']) {
      if (new RegExp(`\\b${b}\\b`).test(lower)) {
        brush = b;
        break;
      }
    }
    let surface = 'top';
    for (const s of ['top', 'bottom', 'front', 'back', 'left', 'right']) {
      if (new RegExp(`\\b${s}\\b`).test(lower)) {
        surface = s;
        break;
      }
    }
    rawCalls.push({
      name: 'sculpt_object',
      args: { id: target.id, brush, surface, radius: 0.9, strength: 0.65, steps: 2 }
    });
    return { reply: `Sculpting the ${surface} of ${target.name} with the ${brush} brush.`, rawCalls, needsClarification: false };
  }

  // 11. Move "A above B" (relative spatial placement)
  const aboveMatch = lower.match(/move\s+(?:the\s+)?(\w+)\s+above\s+(?:the\s+)?(\w+)/);
  if (aboveMatch) {
    const mover = findObjectInSummary(sceneSummary, aboveMatch[1]);
    const anchor = findObjectInSummary(sceneSummary, aboveMatch[2]);
    if (!mover || !anchor) {
      return {
        reply: `Could not find both "${aboveMatch[1]}" and "${aboveMatch[2]}" in the scene.`,
        rawCalls: [],
        needsClarification: true
      };
    }
    const anchorTop = anchor.bounds?.max?.y ?? (anchor.position?.y ?? 0) + 0.75;
    const moverHalfH = (mover.bounds?.size?.y ?? 1.5) * 0.5;
    // Slight overlap (0.25) so subsequent Boolean Union works naturally!
    const targetY = Number((anchorTop + moverHalfH - 0.25).toFixed(3));
    rawCalls.push({
      name: 'transform_object',
      args: {
        id: mover.id,
        position: {
          x: anchor.position?.x ?? 0,
          y: targetY,
          z: anchor.position?.z ?? 0
        }
      }
    });
    return {
      reply: `Moving ${mover.name} above ${anchor.name}.`,
      rawCalls,
      needsClarification: false
    };
  }

  // 12. Transform (move / rotate / scale)
  if (/\b(move|position|translate|rotate|turn|scale|resize|bigger|smaller)\b/.test(lower)) {
    const target = resolveTargetFromText(lower, sceneSummary);
    if (!target) {
      return {
        reply: 'Which object would you like me to transform? Please name the object or select it first.',
        rawCalls: [],
        needsClarification: true
      };
    }

    const args = { id: target.id };
    const coordMatch = lower.match(/(?:to|at)\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/);
    if (coordMatch && /\b(move|position|translate)\b/.test(lower)) {
      args.position = {
        x: Number(coordMatch[1]),
        y: Number(coordMatch[2]),
        z: Number(coordMatch[3])
      };
    } else if (/\bmove\b/.test(lower) && /\b(up|down|left|right)\b/.test(lower)) {
      const distMatch = lower.match(/(\d+(?:\.\d+)?)/);
      const dist = distMatch ? Number(distMatch[1]) : 2;
      args.relative = true;
      args.position = {
        x: /\bright\b/.test(lower) ? dist : /\bleft\b/.test(lower) ? -dist : 0,
        y: /\bup\b/.test(lower) ? dist : /\bdown\b/.test(lower) ? -dist : 0,
        z: 0
      };
    }

    const degMatch = lower.match(/rotate.*?(-?\d+(?:\.\d+)?)\s*(?:deg|degree|degrees|°)?/);
    if (degMatch) {
      const deg = Number(degMatch[1]);
      if (/\bx\b/.test(lower)) args.rotationDegrees = { x: deg };
      else if (/\bz\b/.test(lower)) args.rotationDegrees = { z: deg };
      else args.rotationDegrees = { y: deg };
    }

    if (/\b(scale|resize|bigger|smaller)\b/.test(lower)) {
      const numMatch = lower.match(/(?:by|to)\s*(\d+(?:\.\d+)?)/);
      const factor = numMatch ? Number(numMatch[1]) : /\bsmaller\b/.test(lower) ? 0.5 : 1.5;
      args.scale = { x: factor, y: factor, z: factor };
    }

    if (!args.position && !args.rotationDegrees && !args.scale) {
      return {
        reply: `How would you like to transform ${target.name}? Please specify a position, rotation angle, or scale factor.`,
        rawCalls: [],
        needsClarification: true
      };
    }

    rawCalls.push({ name: 'transform_object', args });
    return { reply: `Transforming ${target.name}.`, rawCalls, needsClarification: false };
  }

  // 13. Material preset & property changes
  for (const preset of MATERIAL_PRESETS) {
    if (new RegExp(`\\b${preset}\\b`).test(lower)) {
      const target = resolveTargetFromText(lower, sceneSummary);
      if (!target) {
        return {
          reply: `Which object should receive the ${preset} material? Please name or select it.`,
          rawCalls: [],
          needsClarification: true
        };
      }
      rawCalls.push({
        name: 'apply_material',
        args: { id: target.id, preset: preset.charAt(0).toUpperCase() + preset.slice(1) }
      });
      return { reply: `Applying ${preset} material to ${target.name}.`, rawCalls, needsClarification: false };
    }
  }

  // Color / roughness / metalness updates
  const colorHex = extractColorHex(lower);
  const roughMatch = lower.match(/roughness\s*(?:to\s*)?(\d+(?:\.\d+)?)/);
  const metalMatch = lower.match(/metal(?:ness|lic)?\s*(?:to\s*)?(\d+(?:\.\d+)?)/);
  if (colorHex || roughMatch || metalMatch || /\bmetallic\b/.test(lower)) {
    const target = resolveTargetFromText(lower, sceneSummary);
    if (!target) {
      return {
        reply: 'Which object would you like me to recolor or update the material on?',
        rawCalls: [],
        needsClarification: true
      };
    }
    const args = { id: target.id };
    if (colorHex) args.color = colorHex;
    if (roughMatch) args.roughness = Math.min(1, Math.max(0, Number(roughMatch[1])));
    if (metalMatch) args.metalness = Math.min(1, Math.max(0, Number(metalMatch[1])));
    else if (/\bmetallic\b/.test(lower)) args.metalness = 0.95;

    rawCalls.push({ name: 'update_material', args });
    return { reply: `Updating material on ${target.name}.`, rawCalls, needsClarification: false };
  }

  // 14. Group / Duplicate / Rename / Select
  if (/\bduplicate\b/.test(lower)) {
    const target = resolveTargetFromText(lower, sceneSummary);
    if (!target) {
      return { reply: 'Which object should I duplicate?', rawCalls: [], needsClarification: true };
    }
    rawCalls.push({ name: 'duplicate_object', args: { id: target.id } });
    return { reply: `Duplicating ${target.name}.`, rawCalls, needsClarification: false };
  }

  if (/\bgroup\b/.test(lower) && objects.length > 0) {
    const ids = selectedIds.length > 0 ? selectedIds : objects.map(o => o.id);
    rawCalls.push({ name: 'group_objects', args: { ids } });
    return { reply: `Grouping ${ids.length} object(s).`, rawCalls, needsClarification: false };
  }

  if (/\bselect\s+all\b/.test(lower)) {
    rawCalls.push({ name: 'select_objects', args: { all: true } });
    return { reply: 'Selecting all visible unlocked objects.', rawCalls, needsClarification: false };
  }

  return {
    reply:
      'I need a bit more detail to perform that action. Try commands like "Create a cube and a sphere", "Move the sphere above the cube", "Merge them", "Make the result metallic gold", "Add a spotlight above the object", "Sculpt the sphere", or "Save the project as My Model".',
    rawCalls: [],
    needsClarification: true
  };
}

/**
 * Generates validated tool calls and assistant reply from a user message.
 * Uses OpenAI, Gemini, or Anthropic if configured via server env vars,
 * otherwise runs the built-in deterministic natural-language planner.
 *
 * When `enhancePrompt` is enabled on cloud providers, runs a layered pipeline
 * over the exact same model (no model change):
 *   Pass 1: Art-Director prompt enhancer -> grounded 3D Technical Blueprint
 *   Pass 2: Executor tool-calling planner -> validated EditorAPI tool calls
 *   Pass 3: Self-repair retry (if any tool calls failed schema validation)
 */
export async function planUserRequest({
  message,
  sceneSummary = {},
  history = [],
  enhancePrompt = true,
  continuation = null,
  images = [],
  critique = null,
  credentials = null
}) {
  const info = resolveProviderInfo(credentials);
  const envEnabled = (process.env.ENABLE_PROMPT_ENHANCER || 'true').trim().toLowerCase() !== 'false';
  const useEnhancer = Boolean(enhancePrompt) && envEnabled;
  const normalizedImages = normalizeImages(images);
  const hasImages = normalizedImages.length > 0;

  const effectiveMessage =
    String(message || '').trim() ||
    (hasImages
      ? 'Analyze the attached reference image(s) and build the subject in 3D as accurately and richly as possible.'
      : '');

  let rawReply = '';
  let rawCalls = [];
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let needsClarification = false;
  let blueprint = critique?.blueprint || continuation?.blueprint || null;
  let enhancementMode = critique
    ? 'visual_critique'
    : continuation
      ? 'continuation'
      : useEnhancer
        ? 'bypassed'
        : 'disabled';
  let enhancementReason = critique
    ? `visual_critique_pass_${Number(critique.critiquePass) || 1}`
    : continuation
      ? continuation.lastError
        ? 'error_recovery'
        : 'multi_step_loop'
      : useEnhancer
        ? 'local_provider'
        : 'disabled_by_user';
  let repaired = false;

  if (info.provider === 'local') {
    if (hasImages) {
      return {
        provider: info.provider,
        model: info.model,
        reply:
          'Image-to-3D requires a vision-capable cloud LLM provider. Configure GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in your .env file and restart the server.',
        toolCalls: [],
        validationErrors: [],
        needsClarification: false,
        needsContinuation: false,
        enhancement: {
          mode: 'unsupported_local_vision',
          reason: 'local_provider',
          blueprint: null,
          repaired: false
        }
      };
    }
    const res = runLocalPlanner(effectiveMessage, sceneSummary);
    rawReply = res.reply;
    rawCalls = res.rawCalls;
    needsClarification = Boolean(res.needsClarification);
  } else {
    const cleanHistory = normalizeHistory(history, effectiveMessage);

    let executorMessage = '';

    if (critique) {
      // Visual Self-Critique pass: compare target reference image(s) with live 3D viewport render
      executorMessage = buildVisualCritiqueMessage({
        originalMessage: critique.originalMessage || effectiveMessage,
        sceneSummary,
        blueprint,
        critiquePass: Number(critique.critiquePass) || 1,
        referenceImageCount: Number(critique.referenceImageCount) || Math.max(1, normalizedImages.length - 1)
      });
    } else if (continuation) {
      // Autonomous continuation / error recovery turn — skip Pass 1 and reuse blueprint
      executorMessage = buildContinuationMessage({
        originalMessage: continuation.originalMessage || effectiveMessage,
        sceneSummary,
        blueprint,
        previousResults: continuation.previousResults || [],
        lastError: continuation.lastError || null,
        turn: Number(continuation.turn) || 2
      });
    } else {
      const intent = classifyPromptIntent(effectiveMessage, { hasImages });
      enhancementReason = intent.reason;

      // Pass 1: Art-Director / Vision Blueprint Enhancement (same model, multimodal when images attached)
      if (useEnhancer && intent.shouldEnhance) {
        try {
          const directorSystem = hasImages ? VISION_ART_DIRECTOR_SYSTEM_PROMPT : ART_DIRECTOR_SYSTEM_PROMPT;
          const directorPrompt = hasImages
            ? buildVisionArtDirectorPrompt(effectiveMessage, sceneSummary, normalizedImages.length)
            : buildArtDirectorPrompt(effectiveMessage, sceneSummary);
          const directorOutput = await callTextCompletion(
            info,
            directorSystem,
            directorPrompt,
            cleanHistory,
            normalizedImages
          );

          if (directorOutput) {
            const ambigMatch = directorOutput.match(/^AMBIGUOUS:\s*(.+)$/is);
            if (ambigMatch) {
              return {
                provider: info.provider,
                model: info.model,
                reply: ambigMatch[1].trim(),
                toolCalls: [],
                validationErrors: [],
                needsClarification: true,
                needsContinuation: false,
                enhancement: {
                  mode: 'clarification',
                  reason: intent.reason,
                  blueprint: null,
                  repaired: false
                }
              };
            }
            blueprint = directorOutput;
            enhancementMode = hasImages ? 'vision_blueprint' : 'blueprint';
          }
        } catch (err) {
          // Never fail the request if Pass 1 has a transient error; fall back to Pass 2 directly
          enhancementMode = 'fallback';
          enhancementReason = err.message || 'enhancer_error';
        }
      } else if (useEnhancer) {
        enhancementMode = 'enriched';
      }

      executorMessage = buildExecutorUserMessage({
        message: effectiveMessage,
        sceneSummary,
        blueprint
      });
    }

    // Pass 2: Tool-Calling Executor (also receives attached images for direct visual grounding)
    const res = await callToolPlanner(info, executorMessage, cleanHistory, normalizedImages);
    rawReply = res.reply;
    rawCalls = res.rawCalls;
    totalPromptTokens += Number(res.usage?.promptTokens || 0);
    totalCompletionTokens += Number(res.usage?.completionTokens || 0);

    // Pass 3: Automatic Schema Self-Repair (max 1 retry if any tool call failed validation)
    const firstCheck = filterAndValidateToolCalls(rawCalls);
    if (firstCheck.validationErrors.length > 0 && useEnhancer) {
      try {
        const repairMessage = buildValidationRepairMessage({
          message: critique?.originalMessage || continuation?.originalMessage || effectiveMessage,
          sceneSummary,
          blueprint,
          previousCalls: rawCalls,
          validationErrors: firstCheck.validationErrors
        });
        const retryRes = await callToolPlanner(info, repairMessage, cleanHistory, normalizedImages);
        totalPromptTokens += Number(retryRes.usage?.promptTokens || 0);
        totalCompletionTokens += Number(retryRes.usage?.completionTokens || 0);
        const retryCheck = filterAndValidateToolCalls(retryRes.rawCalls);
        if (
          retryCheck.validationErrors.length < firstCheck.validationErrors.length ||
          (retryCheck.validationErrors.length === 0 && retryCheck.validCalls.length > 0)
        ) {
          rawCalls = retryRes.rawCalls;
          if (retryRes.reply) rawReply = retryRes.reply;
          repaired = true;
        }
      } catch {
        // Keep Pass 2 output if repair call fails
      }
    }
  }

  const { validCalls, validationErrors } = filterAndValidateToolCalls(rawCalls);
  const needsContinuation =
    info.provider !== 'local' && detectNeedsContinuation(rawReply, validCalls.length);
  const cleanReply = stripControlTags(rawReply);

  return {
    provider: info.provider,
    model: info.model,
    reply: cleanReply,
    toolCalls: validCalls,
    validationErrors,
    needsClarification:
      !needsContinuation &&
      (needsClarification || (validCalls.length === 0 && !validationErrors.length)),
    needsContinuation,
    usage: {
      promptTokens: totalPromptTokens,
      completionTokens: totalCompletionTokens
    },
    enhancement: {
      mode: enhancementMode,
      reason: enhancementReason,
      blueprint,
      repaired
    }
  };
}
