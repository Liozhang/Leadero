/**
 * Chat export utility — converts messages to Markdown and triggers download.
 */

import type { ChatMessage } from '../../types/chat';

interface ExportOptions {
  messages: ChatMessage[];
  sessionTitle: string;
}

const ROLE_LABELS: Record<string, string> = {
  user: 'User',
  assistant: 'Assistant',
  system: 'System',
  error: 'Error',
};

export function exportToMarkdown(options: ExportOptions): string {
  const { messages, sessionTitle } = options;
  const lines: string[] = [];

  lines.push(`# ${sessionTitle}`);
  lines.push(`> Exported from Leadero on ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push(`**${messages.length} messages**`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const msg of messages) {
    const role = ROLE_LABELS[msg.role] ?? msg.role;
    const time = new Date(msg.timestamp).toLocaleString();

    lines.push(`## ${role} (${time})`);
    lines.push('');
    lines.push(msg.content || '');
    lines.push('');

    // Include tool calls from metadata if present
    const toolCalls = msg.metadata?.toolCalls;
    if (toolCalls?.length) {
      lines.push('### Tool Calls');
      for (const tc of toolCalls) {
        const status = tc.success === true ? 'success' : tc.success === false ? 'failed' : 'completed';
        lines.push(`- **${tc.name}**: ${status}`);
      }
      lines.push('');
    }

    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function downloadMarkdown(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
