export interface PersistedChatTurn {
  id: string;
  role: string;
  content: string;
  blueprint?: string | null;
  actionsSummary?: unknown;
  provider?: string | null;
  model?: string | null;
  imageCount?: number;
  createdAt: Date | string;
}

/**
 * Formats a TESSEL project chat + optional scene manifest summary into a
 * clean, token-efficient Markdown handoff prompt for another AI agent
 * (Claude, ChatGPT, Gemini, Cursor, Antigravity, or MCP clients).
 */
export function formatAgentHandoffMarkdown(params: {
  projectName: string;
  projectId: string;
  siteUrl: string;
  shareUrl?: string | null;
  objectCount?: number;
  sceneObjects?: Array<{ name?: string; type?: string }>;
  messages: PersistedChatTurn[];
}): string {
  const { projectName, projectId, siteUrl, shareUrl, objectCount, sceneObjects, messages } =
    params;

  const latestBlueprint =
    [...messages]
      .reverse()
      .find((m) => typeof m.blueprint === 'string' && m.blueprint.trim().length > 0)
      ?.blueprint || null;

  const lines: string[] = [
    `# TESSEL 3D Project — AI Agent Handoff`,
    ``,
    `- **Project:** ${projectName}`,
    `- **Project ID:** \`${projectId}\``,
    `- **Platform:** TESSEL (${siteUrl})`,
  ];

  if (shareUrl) {
    lines.push(`- **Read-Only 3D Viewer:** ${shareUrl}`);
  }
  if (typeof objectCount === 'number') {
    lines.push(`- **Scene Objects:** ${objectCount}`);
  }

  if (sceneObjects && sceneObjects.length > 0) {
    lines.push(``, `## Current Scene Elements`);
    for (const obj of sceneObjects.slice(0, 40)) {
      lines.push(`- ${obj.name || 'Unnamed'} (\`${obj.type || 'mesh'}\`)`);
    }
    if (sceneObjects.length > 40) {
      lines.push(`- ...and ${sceneObjects.length - 40} more objects`);
    }
  }

  if (latestBlueprint) {
    lines.push(``, `## Latest 3D Technical Blueprint`, ``, latestBlueprint.trim());
  }

  lines.push(``, `## Conversation History (${messages.length} turns)`);
  if (messages.length === 0) {
    lines.push(`_No chat messages recorded yet._`);
  } else {
    for (const m of messages) {
      const roleLabel = m.role === 'user' ? 'User' : 'TESSEL AI';
      const actions = Array.isArray(m.actionsSummary)
        ? (m.actionsSummary as Array<{ tool?: string; success?: boolean }>)
        : [];
      const toolTag =
        actions.length > 0
          ? ` _[Tools: ${actions.map((a) => `${a.tool}${a.success === false ? '!' : ''}`).join(', ')}]_`
          : '';
      const imgTag = m.imageCount ? ` _[${m.imageCount} reference image(s)]_` : '';
      lines.push(``, `### ${roleLabel}${imgTag}${toolTag}`, m.content.trim());
    }
  }

  lines.push(
    ``,
    `---`,
    `> **Handoff Note for Receiving Agent:** Continue assisting the user with this 3D model based on the scene elements, blueprint, and prior decisions above.`
  );

  return lines.join('\n');
}
