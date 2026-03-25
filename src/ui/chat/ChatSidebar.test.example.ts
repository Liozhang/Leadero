/**
 * ChatSidebar Component - Usage Example
 *
 * This file demonstrates how to use the ChatSidebar component.
 */

import chatSidebar from "./ChatSidebar";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";

/**
 * Example 1: Basic Usage
 */
async function basicUsage() {
  // 1. Create container element
  const container = document.createElement("div");
  container.id = "sidebar-container";
  document.body.appendChild(container);

  // 2. Initialize sidebar
  await chatSidebar.initialize(container, {
    onSessionSelect: (sessionId) => {
      console.log("Session selected:", sessionId);
      // Load session messages
      loadSessionMessages(sessionId);
    },
    onSessionCreate: (session) => {
      console.log("Session created:", session);
      // Switch to new session
      loadSessionMessages(session.id);
    },
    onSessionDelete: (sessionId) => {
      console.log("Session deleted:", sessionId);
      // Clear chat area if needed
      if (chatSidebar.getSelectedSessionId() === sessionId) {
        clearChatArea();
      }
    },
  });
}

/**
 * Example 2: Load session messages
 */
async function loadSessionMessages(sessionId: string) {
  try {
    const messages = await chatHistoryStore.getMessages(sessionId);
    console.log(`Loaded ${messages.length} messages for session ${sessionId}`);

    // Display messages in your UI
    displayMessages(messages);
  } catch (error) {
    console.error("Failed to load messages:", error);
  }
}

/**
 * Example 3: Display messages in UI
 */
function displayMessages(messages: any[]) {
  const messagesContainer = document.querySelector(".chat-messages");
  if (!messagesContainer) return;

  messagesContainer.innerHTML = messages
    .map((msg) => `
      <div class="chat-message message-${msg.role}">
        <div class="message-header">
          <span class="message-role">${msg.role}</span>
          <span class="message-time">${new Date(msg.timestamp).toLocaleString()}</span>
        </div>
        <div class="message-content">${msg.content}</div>
      </div>
    `)
    .join("");
}

/**
 * Example 4: Clear chat area
 */
function clearChatArea() {
  const messagesContainer = document.querySelector(".chat-messages");
  if (messagesContainer) {
    messagesContainer.innerHTML = "";
  }
}

/**
 * Example 5: Create new session programmatically
 */
function createNewSession() {
  chatSidebar.createNewSession();
}

/**
 * Example 6: Delete a session
 */
function deleteSession(sessionId: string) {
  chatSidebar.deleteSession(sessionId);
}

/**
 * Example 7: Pin/unpin a session
 */
function togglePinSession(sessionId: string) {
  chatSidebar.pinSession(sessionId);
}

/**
 * Example 8: Update session title
 */
function updateSessionTitle(sessionId: string, newTitle: string) {
  chatSidebar.updateSessionTitle(sessionId, newTitle);
}

/**
 * Example 9: Filter sessions
 */
function filterSessions(query: string) {
  chatSidebar.filter(query);
}

/**
 * Example 10: Change grouping mode
 */
function setGroupBy(mode: "date" | "soul" | "none") {
  chatSidebar.setGroupBy(mode);
}

/**
 * Example 11: Refresh session list
 */
async function refreshSessions() {
  await chatSidebar.refresh();
}

/**
 * Example 12: Get selected session
 */
function getSelectedSession() {
  const sessionId = chatSidebar.getSelectedSessionId();
  if (sessionId) {
    console.log("Current session:", sessionId);
    return sessionId;
  } else {
    console.log("No session selected");
    return null;
  }
}

/**
 * Example 13: Integration with chat window
 */
class ChatWindowExample {
  private initialized = false;

  async initialize() {
    if (this.initialized) return;

    // Initialize chat history store
    await chatHistoryStore.initialize();

    // Get container element
    const container = document.querySelector("#sidebar-container");
    if (!container) {
      console.error("Sidebar container not found");
      return;
    }

    // Initialize sidebar
    await chatSidebar.initialize(container as HTMLElement, {
      onSessionSelect: (sessionId) => this.onSessionSelected(sessionId),
      onSessionCreate: (session) => this.onSessionCreated(session),
      onSessionDelete: (sessionId) => this.onSessionDeleted(sessionId),
    });

    // Load selected session if any
    const selectedId = chatSidebar.getSelectedSessionId();
    if (selectedId) {
      await this.loadSession(selectedId);
    }

    this.initialized = true;
    console.log("Chat window initialized");
  }

  private async onSessionSelected(sessionId: string) {
    console.log("Session selected:", sessionId);
    await this.loadSession(sessionId);
  }

  private async onSessionCreated(session: any) {
    console.log("Session created:", session.id);
    await this.loadSession(session.id);
    this.addSystemMessage("New conversation started");
  }

  private onSessionDeleted(sessionId: string) {
    console.log("Session deleted:", sessionId);

    // If deleted session was current, clear UI
    if (chatSidebar.getSelectedSessionId() === sessionId) {
      this.clearMessages();
      this.addSystemMessage("Conversation deleted");
    }
  }

  private async loadSession(sessionId: string) {
    try {
      const session = await chatHistoryStore.getSession(sessionId);
      if (!session) {
        console.error("Session not found:", sessionId);
        return;
      }

      const messages = await chatHistoryStore.getMessages(sessionId);
      this.displayMessages(messages);
    } catch (error) {
      console.error("Failed to load session:", error);
    }
  }

  private displayMessages(messages: any[]) {
    const container = document.querySelector(".chat-messages");
    if (!container) return;

    container.innerHTML = messages
      .map((msg) => this.renderMessage(msg))
      .join("");

    this.scrollToBottom();
  }

  private renderMessage(message: any): string {
    return `
      <div class="chat-message message-${message.role}">
        <div class="message-header">
          <span class="message-role">${this.getRoleName(message.role)}</span>
          <span class="message-time">${this.formatTime(message.timestamp)}</span>
        </div>
        <div class="message-content">${this.escapeHtml(message.content)}</div>
      </div>
    `;
  }

  private clearMessages() {
    const container = document.querySelector(".chat-messages");
    if (container) {
      container.innerHTML = "";
    }
  }

  private addSystemMessage(content: string) {
    const container = document.querySelector(".chat-messages");
    if (!container) return;

    const messageEl = document.createElement("div");
    messageEl.className = "chat-message message-system";
    messageEl.textContent = content;
    container.appendChild(messageEl);

    this.scrollToBottom();
  }

  private scrollToBottom() {
    const container = document.querySelector(".chat-messages");
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }

  private getRoleName(role: string): string {
    const names: Record<string, string> = {
      user: "You",
      assistant: "Assistant",
      system: "System",
      error: "Error",
    };
    return names[role] || role;
  }

  private formatTime(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString();
  }

  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  async destroy() {
    chatSidebar.destroy();
    this.initialized = false;
    console.log("Chat window destroyed");
  }
}

/**
 * Example 14: Full integration with HTML
 */
function exampleHTMLIntegration() {
  // Create the HTML structure
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <link rel="stylesheet" href="chatWindow.css">
      <link rel="stylesheet" href="chatSidebar.css">
    </head>
    <body>
      <div class="chat-window">
        <div class="chat-main">
          <div class="chat-sidebar" id="sidebar-container">
            <!-- ChatSidebar will be rendered here -->
          </div>
          <div class="chat-area">
            <div class="chat-messages"></div>
            <div class="chat-input-container">
              <textarea placeholder="Type a message..."></textarea>
              <button class="send-btn">Send</button>
            </div>
          </div>
        </div>
      </div>

      <script type="module">
        import chatSidebar from './ChatSidebar.ts';

        // Initialize
        const container = document.querySelector('#sidebar-container');
        await chatSidebar.initialize(container, {
          onSessionSelect: (id) => console.log('Selected:', id),
          onSessionCreate: (s) => console.log('Created:', s),
          onSessionDelete: (id) => console.log('Deleted:', id),
        });
      </script>
    </body>
    </html>
  `;

  console.log("HTML example:", html);
}

// Export examples for testing
export {
  basicUsage,
  createNewSession,
  deleteSession,
  togglePinSession,
  updateSessionTitle,
  filterSessions,
  setGroupBy,
  refreshSessions,
  getSelectedSession,
  ChatWindowExample,
  exampleHTMLIntegration,
};
