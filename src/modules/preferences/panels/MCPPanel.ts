/**
 * MCPPanel - MCP (Model Context Protocol) Server/Client management
 *
 * Placeholder panel for MCP functionality.
 * Currently only handles port configuration saving.
 * Full MCP server integration pending.
 */

import type { PreferenceContext } from "../PreferenceContext";
import { BasePanel } from "../BasePanel";
import { getString } from "../../../utils/locale";

const PREFIX = "zotero-prefpane-__addonRef__";

const MCPSERVER_PORT_ID = `${PREFIX}-mcp-port`;
const MCPSERVER_STATUS_ID = `${PREFIX}-mcp-status`;
const MCPSERVER_TEST_BTN_ID = `${PREFIX}-mcp-test`;
const MCPSERVER_TOOLS_LIST_ID = `${PREFIX}-mcp-tools-list`;

const MCPCLIENT_ENABLED_ID = `${PREFIX}-mcp-client-enabled`;
const MCPCLIENT_SERVERS_ID = `${PREFIX}-mcp-client-servers`;
const MCPCLIENT_RELAY_ID = `${PREFIX}-mcp-client-relay`;
const MCPAUTOUPDATE_ID = `${PREFIX}-mcp-auto-update`;

export class MCPPanel extends BasePanel {
  constructor(ctx: PreferenceContext) {
    super(ctx);
  }

  async initialize(doc: Document): Promise<void> {
    this.updateMCPUI(doc);
  }

  destroy(): void {
    // No cleanup needed
  }

  // ==================== UI ====================

  private updateMCPUI(doc: Document): void {
    // Server port
    const portInput = doc.getElementById(MCPSERVER_PORT_ID) as HTMLInputElement | null;
    if (portInput) {
      const savedPort = this.ctx.store.get<number>("mcp.port", 45823);
      portInput.value = String(savedPort);
    }

    // Server status (placeholder)
    const statusSpan = doc.getElementById(MCPSERVER_STATUS_ID) as HTMLElement | null;
    if (statusSpan) {
      statusSpan.textContent = "Status: Under development";
      statusSpan.style.color = "#888";
    }

    // Tools list (static placeholder)
    this.renderToolsList(doc);
  }

  private renderToolsList(doc: Document): void {
    const toolsList = doc.getElementById(MCPSERVER_TOOLS_LIST_ID);
    if (!toolsList) return;

    while (toolsList.firstChild) {
      toolsList.removeChild(toolsList.firstChild);
    }

    const tools = [
      "search-library - Search Zotero items",
      "get_item - Get item details",
      "get_notes - Get item notes",
      "get_annotations - Get PDF annotations",
      "list_collections - List all collections",
      "ask_leadero - Send query to Leadero agent",
    ];

    for (const tool of tools) {
      const label = doc.createElement("label");
      label.textContent = `• ${tool}`;
      toolsList.appendChild(label);
    }
  }

  // ==================== Event Handlers ====================

  bindEvents(): void {
    const doc = this.ctx.doc;

    // Test button (placeholder)
    const testBtn = doc.getElementById(MCPSERVER_TEST_BTN_ID);
    if (testBtn) {
      testBtn.addEventListener("click", () => this.handleTestMCP(doc));
    }

    // Auto-save port on change
    const portInput = doc.getElementById(MCPSERVER_PORT_ID) as HTMLInputElement | null;
    if (portInput) {
      portInput.addEventListener("change", () => {
        const port = parseInt(portInput.value, 10);
        if (!isNaN(port) && port >= 1024 && port <= 65535) {
          this.ctx.store.set("mcp.port", port);
        }
      });
    }
  }

  private handleTestMCP(doc: Document): void {
    // Placeholder - MCP server not yet implemented
    const statusSpan = doc.getElementById(MCPSERVER_STATUS_ID) as HTMLElement | null;
    if (statusSpan) {
      statusSpan.textContent = "Status: Not yet implemented";
      statusSpan.style.color = "orange";
    }
  }
}
