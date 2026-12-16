import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TOOL_DEFINITIONS, validateToolArgs } from '../shared/toolSchemas.js';
import { getProviderInfo, planUserRequest } from './llmProvider.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PROJECTS_DIR = path.join(ROOT_DIR, 'projects');

// Load optional .env file server-side without external dependencies
function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// Active browser bridge SSE clients: sessionId -> { res, connectedAt }
const bridgeClients = new Map();
// Pending bridge tool requests: requestId -> { resolve, timer }
const pendingBridgeRequests = new Map();

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

function getLatestBridgeClient() {
  let latest = null;
  for (const client of bridgeClients.values()) {
    if (!latest || client.connectedAt > latest.connectedAt) {
      latest = client;
    }
  }
  return latest;
}

/**
 * Sends a validated tool execution request over SSE to the active browser editor
 * and awaits the structured response.
 */
function dispatchToBridge(tool, args, confirmed = false, timeoutMs = 15000) {
  const client = getLatestBridgeClient();
  if (!client) {
    return Promise.resolve({
      success: false,
      code: 'NO_ACTIVE_EDITOR',
      error: 'No active 3D Editor browser session is connected to the bridge.'
    });
  }

  const check = validateToolArgs(tool, args);
  if (!check.valid) {
    return Promise.resolve({
      success: false,
      code: 'INVALID_ARGS',
      error: check.errors.join(' ')
    });
  }

  const requestId = crypto.randomUUID();
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      pendingBridgeRequests.delete(requestId);
      resolve({
        success: false,
        code: 'BRIDGE_TIMEOUT',
        error: `Timed out waiting for editor response on tool "${tool}".`
      });
    }, timeoutMs);

    pendingBridgeRequests.set(requestId, { resolve, timer });
    const payload = JSON.stringify({ requestId, tool, args, confirmed });
    client.res.write(`event: tool_request\ndata: ${payload}\n\n`);
  });
}

function serveStaticFile(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(ROOT_DIR, `.${cleanPath}`);

  // Prevent directory traversal & never serve .env or server/ secrets
  if (
    !resolved.startsWith(ROOT_DIR) ||
    path.basename(resolved).startsWith('.env') ||
    resolved.startsWith(path.join(ROOT_DIR, 'server')) ||
    resolved.startsWith(path.join(ROOT_DIR, 'mcp'))
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(resolved).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    // Health & Provider status
    if (req.method === 'GET' && pathname === '/api/health') {
      const info = getProviderInfo();
      return sendJson(res, 200, {
        status: 'ok',
        provider: info.provider,
        model: info.model,
        bridgeConnected: bridgeClients.size > 0,
        activeSessions: bridgeClients.size,
        toolCount: TOOL_DEFINITIONS.length
      });
    }

    // List validated tool definitions
    if (req.method === 'GET' && pathname === '/api/tools') {
      return sendJson(res, 200, { tools: TOOL_DEFINITIONS });
    }

    // AI Chat Planning Endpoint (LLM credentials stay strictly server-side)
    if (req.method === 'POST' && pathname === '/api/chat') {
      const body = await readJsonBody(req);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const images = Array.isArray(body.images) ? body.images : [];
      if (!message && images.length === 0) {
        return sendJson(res, 400, { success: false, error: 'Message or reference image is required.' });
      }

      const plan = await planUserRequest({
        message,
        sceneSummary: body.sceneSummary || {},
        history: Array.isArray(body.history) ? body.history : [],
        enhancePrompt: body.enhancePrompt !== false,
        continuation: body.continuation && typeof body.continuation === 'object' ? body.continuation : null,
        images,
        critique: body.critique && typeof body.critique === 'object' ? body.critique : null
      });

      return sendJson(res, 200, { success: true, ...plan });
    }

    // Browser Bridge SSE stream
    if (req.method === 'GET' && pathname === '/api/bridge/events') {
      const sessionId = url.searchParams.get('sessionId') || crypto.randomUUID();
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ sessionId })}\n\n`);

      bridgeClients.set(sessionId, { res, connectedAt: Date.now() });

      const keepAlive = setInterval(() => {
        res.write(': ping\n\n');
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        bridgeClients.delete(sessionId);
      });
      return;
    }

    // Browser Bridge Result callback
    if (req.method === 'POST' && pathname === '/api/bridge/result') {
      const body = await readJsonBody(req);
      const pending = pendingBridgeRequests.get(body.requestId);
      if (pending) {
        clearTimeout(pending.timer);
        pendingBridgeRequests.delete(body.requestId);
        pending.resolve(body.result);
      }
      return sendJson(res, 200, { ok: true });
    }

    // External / MCP Bridge Execution Endpoint
    if (req.method === 'POST' && pathname === '/api/bridge/execute') {
      const body = await readJsonBody(req);
      const result = await dispatchToBridge(
        body.tool,
        body.args || {},
        Boolean(body.confirmed)
      );
      return sendJson(res, result.success ? 200 : 400, result);
    }

    // Server-side Project Persistence
    if (req.method === 'POST' && pathname === '/api/projects') {
      const body = await readJsonBody(req);
      const rawName = String(body.name || 'project').trim();
      const safeSlug = rawName.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'project';
      const fileName = `${safeSlug}.json`;

      fs.mkdirSync(PROJECTS_DIR, { recursive: true });
      const targetPath = path.join(PROJECTS_DIR, fileName);
      fs.writeFileSync(targetPath, JSON.stringify(body.data || {}, null, 2), 'utf8');

      return sendJson(res, 200, {
        success: true,
        name: rawName,
        fileName
      });
    }

    if (req.method === 'GET' && pathname === '/api/projects') {
      if (!fs.existsSync(PROJECTS_DIR)) {
        return sendJson(res, 200, { projects: [] });
      }
      const files = fs
        .readdirSync(PROJECTS_DIR)
        .filter(f => f.endsWith('.json'))
        .map(f => ({ fileName: f }));
      return sendJson(res, 200, { projects: files });
    }

    // Static frontend files
    if (req.method === 'GET') {
      return serveStaticFile(pathname, res);
    }

    sendJson(res, 404, { error: 'Not Found' });
  } catch (err) {
    sendJson(res, 500, {
      success: false,
      error: err.message || 'Internal server error.'
    });
  }
});

server.listen(PORT, HOST, () => {
  const info = getProviderInfo();
  console.log(`3D Studio Server running at http://${HOST}:${PORT}`);
  console.log(`AI Provider: ${info.provider} (${info.model}) | Tools: ${TOOL_DEFINITIONS.length}`);
});
