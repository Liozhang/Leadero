/**
 * Chat window HTML template
 * Extracted from ChatWindow.buildHTML().
 */

import Icons, { IconName } from "../../../utils/icons";
import { getString } from "../../../utils/locale";

export function buildChatWindowHTML(): string {
  return `
      <div id="leadero-chat-window">
        <!-- Main Content Area -->
        <div class="chat-main">
          <!-- Sidebar (floating overlay) -->
          <div class="chat-sidebar">
            <div class="sidebar-header">
              <div class="sidebar-search">
                <span class="search-icon">${Icons.get(IconName.Search, { size: 14 })}</span>
                <input type="text" placeholder="Search sessions..." />
              </div>
              <div class="custom-select soul-select" id="leadero-soul-select" data-value="">
                <div class="custom-select-trigger">
                  <span class="custom-select-text">Soul</span>
                  <span class="custom-select-arrow">&#9662;</span>
                </div>
                <div class="custom-select-options"></div>
              </div>
            </div>
            <div class="sidebar-actions">
              <div class="new-session-btn" data-action="newSession">
                ${Icons.get(IconName.Plus, { size: 14 })} New Chat
              </div>
              <div class="sidebar-btn" data-action="export" title="Export chat">
                ${Icons.get(IconName.Download, { size: 14 })}
              </div>
              <div class="sidebar-btn" data-action="import" title="Import history">
                ${Icons.get(IconName.Download, { size: 14 })}
              </div>
            </div>
            <div class="sidebar-sessions"></div>
            <div class="sidebar-jump">
              <input type="text" class="sidebar-jump-input" placeholder="Jump to session ID..." data-action="jumpSession" />
            </div>
          </div>

          <!-- Chat Area -->
          <div class="chat-area">
            <div class="sidebar-toggle-btn" data-action="toggleSidebar" title="Toggle sidebar">
              <span>☰</span>
            </div>

            <!-- Messages -->
            <div class="chat-messages">
              <div class="chat-empty-state">
                <div class="empty-state-icon"><img src="chrome://leadero/content/icons/icon.svg" style="width:48px;height:48px;" /></div>
                <div class="empty-state-title">Leadero</div>
                <div class="empty-state-text">Leading open academic agent for Zotero</div>
              </div>
            </div>

            <!-- Follower Status Bar (multi-agent) -->
            <!-- Status -->
            <div class="chat-status status-idle">
              <span class="status-dot"></span>
              <span class="status-text">Ready</span>
              <span class="tool-badges"></span>
              <span class="status-meta">
                <span class="status-meta-model" id="status-meta-model"></span>
                <span class="status-meta-tokens" id="status-meta-tokens"></span>
                <span class="status-meta-cost" id="status-meta-cost"></span>
              </span>
            </div>

            <!-- Toolbar -->
            <div class="chat-toolbar">
              <div class="mode-selector">
                <div class="mode-btn active" data-mode="chat" title="${getString("chat-mode-chat")}">Chat</div>
                <div class="mode-btn" data-mode="agent" title="${getString("chat-mode-agent")}">Agent</div>
              </div>
              <div class="custom-select dropdown-up" id="leadero-skill-select" data-value="">
                <div class="custom-select-trigger">
                  <span class="custom-select-text">Skills...</span>
                  <span class="custom-select-arrow">&#9662;</span>
                </div>
                <div class="custom-select-options"></div>
              </div>
              <div class="custom-select dropdown-up" id="leadero-prompt-select" data-value="">
                <div class="custom-select-trigger">
                  <span class="custom-select-text">Prompts...</span>
                  <span class="custom-select-arrow">&#9662;</span>
                </div>
                <div class="custom-select-options"></div>
              </div>
              <div class="prompt-toggle-btn" data-action="togglePrompt" title="${getString("chat-prompt-toggle")}">
                <span>&#9998;</span>
              </div>
              <div class="attachment-btn" data-action="attachItem" title="${getString("chat-attach-item")}">
                <span>📎</span>
              </div>
            </div>

            <!-- Custom Instructions Panel (collapsible) -->
            <div class="chat-prompt-panel" style="display:none;">
              <textarea class="custom-instructions-input" placeholder="${getString("chat-custom-instructions-placeholder")}" rows="3"></textarea>
            </div>

            <!-- Scroll to bottom indicator -->
            <div class="scroll-to-bottom-btn" style="display:none;" data-action="scrollToBottom">
              <span>↓</span>
            </div>

            <!-- Input -->
            <div class="chat-input-container">
              <div class="attachment-preview-area" style="display:none;"></div>
              <div class="chat-input-row">
                <textarea placeholder="${getString("chat-placeholder")}" rows="1"></textarea>
                <div class="send-btn" data-action="send" title="${getString("chat-action-send")}">
                  <span class="icon-send">${Icons.get(IconName.Send, { size: 18 })}</span>
                  <span class="icon-stop" style="display:none">${Icons.get(IconName.Square, { size: 14 })}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
}
