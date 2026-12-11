#!/usr/bin/env node
/**
 * Standalone Model Context Protocol (MCP) Server for 3D Studio.
 *
 * Transport: stdio (newline-delimited JSON-RPC 2.0)
 * Bridge:    Forwards validated tool calls to the active browser editor session
 *            via the backend HTTP->SSE bridge (EDITOR_BRIDGE_URL, default http://127.0.0.1:8080).
 *
 * Never accesses browser memory or Three.js objects directly.
 */

import readline from 'node:readline';
import { TOOL_DEFINITIONS, validateToolArgs } from '../shared/toolSchemas.js';

const BRIDGE_BASE_URL = (process.env.EDITOR_BRIDGE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');

const SERVER_INFO = {
  name: 'threejs-3d-studio-mcp',
  version: '2.0.0'
};

function sendRpc(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function sendResult(id, result) {
  sendRpc({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message, data = undefined) {
  sendRpc({
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message }
  });
}

async function handleToolCall(name, args) {
  const check = validateToolArgs(name, args);
  if (!check.valid) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            success: false,
            code: 'INVALID_ARGS',
            errors: check.errors
          })
        }
      ]
    };
  }

  try {
    const resp = await fetch(`${BRIDGE_BASE_URL}/api/bridge/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: name, args: args || {} })
    });

    const data = await resp.json();
    return {
      isError: !data.success,
      content: [
        {
          type: 'text',
          text: JSON.stringify(data, null, 2)
        }
      ]
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            success: false,
            code: 'BRIDGE_UNREACHABLE',
            error: `Could not reach 3D Studio backend at ${BRIDGE_BASE_URL}: ${err.message}`
          })
        }
      ]
    };
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

rl.on('line', async line => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return sendError(null, -32700, 'Parse error');
  }

  const { id, method, params } = msg;

  // Notifications have no id and expect no response
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      return sendResult(id, {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: {}
        },
        serverInfo: SERVER_INFO
      });
    }

    if (method === 'ping') {
      return sendResult(id, {});
    }

    if (method === 'tools/list') {
      const tools = TOOL_DEFINITIONS.map(t => ({
        name: t.name,
        description: t.description,
        inputSchema: t.parameters
      }));
      return sendResult(id, { tools });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const result = await handleToolCall(toolName, toolArgs);
      return sendResult(id, result);
    }

    return sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    return sendError(id, -32603, err.message || 'Internal error');
  }
});
