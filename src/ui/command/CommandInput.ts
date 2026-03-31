/**
 * CommandInput - Natural language command input UI
 *
 * Provides an input interface for natural language commands,
 * with intent analysis and skill suggestions.
 *
 * @module ui/command/CommandInput
 */

import IntentAnalyzer from '../../core/command/IntentAnalyzer';
import CommandModeEngine from '../../core/command/CommandModeEngine';
import AgentEngine from '../../core/agent/AgentEngine';
import { log, logError } from '../../utils/logger';
import { getPref, setPref } from '../../utils/prefs';

/**
 * Command history entry
 */
interface CommandHistory {
  input: string;
  intent: string;
  timestamp: number;
  success: boolean;
}

/**
 * Command Input Panel
 * XUL-based UI for natural language command input
 */
export class CommandInput {
  private panel: any = null;
  private history: CommandHistory[] = [];
  private maxHistory = 50;

  // Bound event handler references for cleanup
  private boundHandlers: {
    toggleClick: (() => void) | null;
    sendClick: (() => void) | null;
    quickActionClicks: Array<{ el: any; fn: () => void }>;
    clearHistoryClick: (() => void) | null;
    inputKeypress: ((e: KeyboardEvent) => void) | null;
    inputChange: (() => void) | null;
    historyDblclick: (() => void) | null;
    debounceTimer: ReturnType<typeof setTimeout> | null;
  } = {
    toggleClick: null,
    sendClick: null,
    quickActionClicks: [],
    clearHistoryClick: null,
    inputKeypress: null,
    inputChange: null,
    historyDblclick: null,
    debounceTimer: null,
  };

  /**
   * Initialize the command input panel
   */
  initialize(window: Window): void {
    this.panel = window.document;
    this.setupUI();
    this.bindEvents();
    this.loadHistory();
  }

  /**
   * Clean up all event listeners and references
   */
  destroy(): void {
    // Clear debounce timer
    if (this.boundHandlers.debounceTimer) {
      clearTimeout(this.boundHandlers.debounceTimer);
      this.boundHandlers.debounceTimer = null;
    }

    // Remove toggle button listener
    const toggleBtn = this.panel?.getElementById('zoteroclaw-command-panel')
      ?.querySelector('button');
    if (toggleBtn && this.boundHandlers.toggleClick) {
      toggleBtn.removeEventListener('click', this.boundHandlers.toggleClick);
    }

    // Remove send button listener
    const sendBtn = this.panel?.getElementById('zoteroclaw-command-send');
    if (sendBtn && this.boundHandlers.sendClick) {
      sendBtn.removeEventListener('click', this.boundHandlers.sendClick);
    }

    // Remove quick action button listeners
    for (const { el, fn } of this.boundHandlers.quickActionClicks) {
      el?.removeEventListener?.('click', fn);
    }

    // Remove clear history button listener
    if (this.boundHandlers.clearHistoryClick) {
      const clearBtn = this.panel?.querySelector('#zoteroclaw-history-section button');
      clearBtn?.removeEventListener?.('click', this.boundHandlers.clearHistoryClick);
    }

    // Remove input listeners
    const input = this.panel?.getElementById('zoteroclaw-command-input');
    if (input) {
      if (this.boundHandlers.inputKeypress) {
        input.removeEventListener('keypress', this.boundHandlers.inputKeypress);
      }
      if (this.boundHandlers.inputChange) {
        input.removeEventListener('input', this.boundHandlers.inputChange);
      }
    }

    // Remove history list listener
    const historyList = this.panel?.getElementById('zoteroclaw-command-history');
    if (historyList && this.boundHandlers.historyDblclick) {
      historyList.removeEventListener('dblclick', this.boundHandlers.historyDblclick);
    }

    // Clear all references
    this.boundHandlers = {
      toggleClick: null,
      sendClick: null,
      quickActionClicks: [],
      clearHistoryClick: null,
      inputKeypress: null,
      inputChange: null,
      historyDblclick: null,
      debounceTimer: null,
    };
    this.panel = null;

    log('[CommandInput] Destroyed');
  }

  /**
   * Set up UI elements
   */
  private setupUI(): void {
    // Check if panel already exists
    if (this.panel.getElementById('zoteroclaw-command-panel')) {
      return;
    }

    // Create main panel container
    const panel = this.panel.createElement('vbox');
    panel.id = 'zoteroclaw-command-panel';
    panel.setAttribute('hidden', 'true');
    panel.setAttribute('style', 'padding: 10px; max-width: 600px;');

    // Header
    const header = this.createHeader();
    panel.appendChild(header);

    // Input section
    const inputSection = this.createInputSection();
    panel.appendChild(inputSection);

    // Intent display
    const intentSection = this.createIntentSection();
    panel.appendChild(intentSection);

    // Result display
    const resultSection = this.createResultSection();
    panel.appendChild(resultSection);

    // History section
    const historySection = this.createHistorySection();
    panel.appendChild(historySection);

    // Add to Zotero pane
    const zoteroPane = this.panel.getElementById('zotero-pane');
    if (zoteroPane) {
      zoteroPane.appendChild(panel);
    }

    log('[CommandInput] Panel initialized');
  }

  /**
   * Create header section
   */
  private createHeader(): any {
    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'margin-bottom: 10px;');

    const titleLabel = this.panel.createElement('label');
    titleLabel.setAttribute('value', '🤖 Claw Command');
    titleLabel.setAttribute('style', 'font-size: 14px; font-weight: bold;');

    const descLabel = this.panel.createElement('label');
    descLabel.setAttribute('value', 'Tell Claw what you want to do in plain English');
    descLabel.setAttribute('style', 'color: gray; margin-left: 10px;');

    hbox.appendChild(titleLabel);
    hbox.appendChild(descLabel);
    hbox.appendChild(this.panel.createElement('spacer'));

    // Toggle button
    const toggleBtn = this.panel.createElement('button');
    toggleBtn.id = 'zoteroclaw-command-toggle';
    toggleBtn.setAttribute('label', 'Hide');
    this.boundHandlers.toggleClick = () => this.toggle();
    toggleBtn.addEventListener('click', this.boundHandlers.toggleClick);
    hbox.appendChild(toggleBtn);

    return hbox;
  }

  /**
   * Create input section
   */
  private createInputSection(): any {
    const vbox = this.panel.createElement('vbox');
    vbox.id = 'zoteroclaw-command-input-section';

    // Input textbox
    const inputHbox = this.panel.createElement('hbox');
    inputHbox.setAttribute('align', 'center');

    const input = this.panel.createElement('textbox');
    input.id = 'zoteroclaw-command-input';
    input.setAttribute('flex', '1');
    input.setAttribute('placeholder', 'e.g., "Find all papers about machine learning from 2023"');
    input.setAttribute('style', 'min-height: 60px; multiline: true;');

    const sendBtn = this.panel.createElement('button');
    sendBtn.id = 'zoteroclaw-command-send';
    sendBtn.setAttribute('label', 'Send');
    sendBtn.setAttribute('style', 'min-width: 80px;');
    this.boundHandlers.sendClick = () => this.executeCommand();
    sendBtn.addEventListener('click', this.boundHandlers.sendClick);

    inputHbox.appendChild(input);
    inputHbox.appendChild(sendBtn);
    vbox.appendChild(inputHbox);

    // Quick action buttons
    const quickActions = this.panel.createElement('hbox');
    quickActions.setAttribute('style', 'margin-top: 5px;');

    const quickActionsLabel = this.panel.createElement('label');
    quickActionsLabel.setAttribute('value', 'Quick:');
    quickActionsLabel.setAttribute('style', 'color: gray; font-size: smaller;');
    quickActions.appendChild(quickActionsLabel);

    const actions = [
      { label: 'Search selected', command: 'Search for more papers like the selected ones' },
      { label: 'Summarize', command: 'Summarize the selected items' },
      { label: 'Export', command: 'Export selected as bibliography' },
      { label: 'Find duplicates', command: 'Check for duplicates in my library' },
    ];

    actions.forEach(action => {
      const btn = this.panel.createElement('button');
      btn.setAttribute('label', action.label);
      btn.setAttribute('style', 'font-size: smaller; padding: 2px 8px;');
      const fn = () => {
        const input = this.panel.getElementById('zoteroclaw-command-input') as HTMLInputElement;
        if (input) {
          input.value = action.command;
          input.focus();
        }
      };
      btn.addEventListener('click', fn);
      this.boundHandlers.quickActionClicks.push({ el: btn, fn });
      quickActions.appendChild(btn);
    });

    vbox.appendChild(quickActions);

    return vbox;
  }

  /**
   * Create intent display section
   */
  private createIntentSection(): any {
    const groupbox = this.panel.createElement('groupbox');
    groupbox.id = 'zoteroclaw-intent-section';
    groupbox.setAttribute('style', 'margin-top: 10px;');

    const caption = this.panel.createElement('caption');
    caption.setAttribute('label', 'Analyzed Intent');
    groupbox.appendChild(caption);

    const vbox = this.panel.createElement('vbox');
    vbox.id = 'zoteroclaw-intent-content';

    // Initial state
    const placeholderLabel = this.panel.createElement('label');
    placeholderLabel.setAttribute('value', 'Enter a command above to see the analyzed intent');
    placeholderLabel.setAttribute('style', 'color: gray; text-align: center; padding: 20px;');
    vbox.appendChild(placeholderLabel);

    groupbox.appendChild(vbox);
    return groupbox;
  }

  /**
   * Create result display section (inline, replaces alert)
   */
  private createResultSection(): any {
    const groupbox = this.panel.createElement('groupbox');
    groupbox.id = 'zoteroclaw-result-section';
    groupbox.setAttribute('style', 'margin-top: 10px;');

    const caption = this.panel.createElement('caption');
    caption.setAttribute('label', 'Result');
    groupbox.appendChild(caption);

    const vbox = this.panel.createElement('vbox');
    vbox.id = 'zoteroclaw-result-content';

    // Initial placeholder
    const placeholderLabel = this.panel.createElement('label');
    placeholderLabel.setAttribute('value', 'Results will appear here after executing a command');
    placeholderLabel.setAttribute('style', 'color: gray; text-align: center; padding: 10px;');
    vbox.appendChild(placeholderLabel);

    groupbox.appendChild(vbox);
    return groupbox;
  }

  /**
   * Create history section
   */
  private createHistorySection(): any {
    const groupbox = this.panel.createElement('groupbox');
    groupbox.id = 'zoteroclaw-history-section';
    groupbox.setAttribute('style', 'margin-top: 10px;');

    const caption = this.panel.createElement('caption');
    caption.setAttribute('label', 'Command History');

    const clearBtn = this.panel.createElement('button');
    clearBtn.id = 'zoteroclaw-history-clear';
    clearBtn.setAttribute('label', 'Clear');
    clearBtn.setAttribute('style', 'font-size: smaller;');
    this.boundHandlers.clearHistoryClick = () => this.clearHistory();
    clearBtn.addEventListener('click', this.boundHandlers.clearHistoryClick);

    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('flex', '1');
    hbox.appendChild(caption);
    hbox.appendChild(this.panel.createElement('spacer'));
    hbox.appendChild(clearBtn);

    groupbox.appendChild(hbox);

    // History list
    const list = this.panel.createElement('richlistbox');
    list.id = 'zoteroclaw-command-history';
    list.setAttribute('style', 'min-height: 150px; max-height: 250px;');

    // Empty state
    const emptyItem = this.panel.createElement('richlistitem');
    emptyItem.setAttribute('disabled', 'true');
    const emptyLabel = this.panel.createElement('label');
    emptyLabel.setAttribute('value', 'No commands executed yet');
    emptyLabel.setAttribute('style', 'color: gray; text-align: center; padding: 30px;');
    emptyItem.appendChild(emptyLabel);
    list.appendChild(emptyItem);

    groupbox.appendChild(list);

    return groupbox;
  }

  /**
   * Bind event handlers
   */
  private bindEvents(): void {
    // Enter key in input (Ctrl+Enter to send)
    const input = this.panel.getElementById('zoteroclaw-command-input');
    if (input) {
      this.boundHandlers.inputKeypress = (e: KeyboardEvent) => {
        if (e.key === 'Enter' && e.ctrlKey) {
          this.executeCommand();
        }
      };
      input.addEventListener('keypress', this.boundHandlers.inputKeypress);

      // Analyze intent on input change (debounced)
      this.boundHandlers.inputChange = () => {
        if (this.boundHandlers.debounceTimer) {
          clearTimeout(this.boundHandlers.debounceTimer);
        }
        this.boundHandlers.debounceTimer = setTimeout(() => {
          this.analyzeIntent();
        }, 500);
      };
      input.addEventListener('input', this.boundHandlers.inputChange);
    }

    // Double-click on history to re-execute
    const historyList = this.panel.getElementById('zoteroclaw-command-history');
    if (historyList) {
      this.boundHandlers.historyDblclick = () => {
        const selectedItem = (historyList as any).selectedItem;
        if (selectedItem) {
          const command = selectedItem.getAttribute('data-command');
          if (command) {
            const input = this.panel.getElementById('zoteroclaw-command-input') as HTMLInputElement;
            if (input) {
              input.value = command;
              this.executeCommand();
            }
          }
        }
      };
      historyList.addEventListener('dblclick', this.boundHandlers.historyDblclick);
    }
  }

  /**
   * Analyze the current input intent
   */
  private async analyzeIntent(): Promise<void> {
    const input = this.panel.getElementById('zoteroclaw-command-input') as HTMLInputElement;
    const intentContent = this.panel.getElementById('zoteroclaw-intent-content');
    if (!input || !intentContent) return;

    const userInput = input.value.trim();
    if (!userInput) {
      intentContent.innerHTML = `
        <label value="Enter a command above to see the analyzed intent"
               style="color: gray; text-align: center; padding: 20px;"/>
      `;
      return;
    }

    try {
      // Get selected items for context
      const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
      const selectedItems = zoteroPane?.getSelectedItems() || [];
      const selectedItemIDs = selectedItems.map((item: any) => item.id);

      const analysis = await IntentAnalyzer.analyzeIntent(userInput, {
        selectedItems: selectedItemIDs,
      });

      // Display analysis
      this.displayIntent(analysis);
    } catch (error) {
      logError('[CommandInput] Intent analysis failed:', error);
    }
  }

  /**
   * Display analyzed intent
   */
  private displayIntent(analysis: any): void {
    const intentContent = this.panel.getElementById('zoteroclaw-intent-content');
    if (!intentContent) return;

    // Clear existing content
    while (intentContent.firstChild) {
      intentContent.removeChild(intentContent.firstChild);
    }

    // Create intent display
    const vbox = this.panel.createElement('vbox');

    // Intent type
    const typeBox = this.panel.createElement('hbox');
    const typeLabel = this.panel.createElement('label');
    typeLabel.setAttribute('value', 'Intent:');
    typeLabel.setAttribute('style', 'font-weight: bold;');
    const typeValue = this.panel.createElement('label');
    typeValue.setAttribute('value', analysis.intentType);
    typeValue.setAttribute('style', `color: ${this.getIntentColor(analysis.intentType)}; font-weight: bold; margin-left: 10px;`);
    typeBox.appendChild(typeLabel);
    typeBox.appendChild(typeValue);
    vbox.appendChild(typeBox);

    // Confidence
    const confBox = this.panel.createElement('hbox');
    const confLabel = this.panel.createElement('label');
    confLabel.setAttribute('value', `Confidence: ${(analysis.confidence * 100).toFixed(0)}%`);
    confLabel.setAttribute('style', `color: ${analysis.confidence > 0.7 ? 'green' : 'orange'}; font-size: smaller;`);
    confBox.appendChild(confLabel);
    vbox.appendChild(confBox);

    // Suggested skills
    if (analysis.suggestedSkills && analysis.suggestedSkills.length > 0) {
      const skillsBox = this.panel.createElement('hbox');
      const skillsLabel = this.panel.createElement('label');
      skillsLabel.setAttribute('value', 'Skills:');
      skillsLabel.setAttribute('style', 'font-size: smaller; color: gray;');
      skillsBox.appendChild(skillsLabel);

      analysis.suggestedSkills.forEach((skill: string) => {
        const skillBadge = this.panel.createElement('label');
        skillBadge.setAttribute('value', skill);
        skillBadge.setAttribute('style', 'background: #e3f2fd; color: #1976d2; padding: 2px 8px; border-radius: 3px; margin-left: 5px; font-size: smaller;');
        skillsBox.appendChild(skillBadge);
      });

      vbox.appendChild(skillsBox);
    }

    // Entities
    if (analysis.entities) {
      const entitiesVbox = this.panel.createElement('vbox');
      entitiesVbox.setAttribute('style', 'margin-top: 5px;');

      if (analysis.entities.query) {
        const queryLabel = this.panel.createElement('label');
        queryLabel.setAttribute('value', `Query: "${analysis.entities.query}"`);
        queryLabel.setAttribute('style', 'font-size: smaller; color: gray;');
        entitiesVbox.appendChild(queryLabel);
      }

      if (analysis.entities.tags && analysis.entities.tags.length > 0) {
        const tagsLabel = this.panel.createElement('label');
        tagsLabel.setAttribute('value', `Tags: ${analysis.entities.tags.join(', ')}`);
        tagsLabel.setAttribute('style', 'font-size: smaller; color: gray;');
        entitiesVbox.appendChild(tagsLabel);
      }

      if (entitiesVbox.childNodes.length > 0) {
        vbox.appendChild(entitiesVbox);
      }
    }

    // Reasoning
    if (analysis.reasoning) {
      const reasoningLabel = this.panel.createElement('label');
      reasoningLabel.setAttribute('value', analysis.reasoning);
      reasoningLabel.setAttribute('style', 'font-size: smaller; color: #666; margin-top: 5px;');
      vbox.appendChild(reasoningLabel);
    }

    intentContent.appendChild(vbox);
  }

  /**
   * Execute the command
   */
  private async executeCommand(): Promise<void> {
    const input = this.panel.getElementById('zoteroclaw-command-input') as HTMLInputElement;
    const sendBtn = this.panel.getElementById('zoteroclaw-command-send');

    const userInput = input.value.trim();
    if (!userInput) return;

    // Update button state
    sendBtn.setAttribute('label', 'Running...');
    sendBtn.setAttribute('disabled', 'true');

    try {
      // Get context
      const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
      const selectedItems = zoteroPane?.getSelectedItems() || [];
      const selectedItemIDs = selectedItems.map((item: any) => item.id);

      // Execute via CommandModeEngine (analyze → plan → execute)
      let result: { content?: string; success?: boolean; error?: string };
      try {
        result = await CommandModeEngine.processCommand(userInput, {
          selectedItems: selectedItemIDs,
        });
      } catch (commandError: any) {
        // Fallback to AgentEngine if Command Mode fails
        log('[CommandInput] CommandModeEngine failed, falling back to AgentEngine:', commandError);
        const agentResult = await AgentEngine.execute({
          message: userInput,
          context: {
            itemId: selectedItemIDs[0],
          },
        });
        result = {
          content: agentResult.content,
          success: !agentResult.error,
          error: agentResult.error,
        };
      }

      // Add to history
      this.addToHistory(userInput, result.success ? 'success' : 'failed');

      // Clear input
      input.value = '';

      // Show result inline
      this.showResult(result);

      log('[CommandInput] Command executed successfully');
    } catch (error: any) {
      logError('[CommandInput] Command execution failed:', error);
      this.addToHistory(userInput, 'failed');

      // Show error inline
      this.showError(error.message || 'Command execution failed');
    } finally {
      sendBtn.setAttribute('label', 'Send');
      sendBtn.removeAttribute('disabled');
    }
  }

  /**
   * Add command to history
   */
  private addToHistory(input: string, status: 'success' | 'failed' | 'completed'): void {
    const entry: CommandHistory = {
      input,
      intent: 'analyzed', // Would be populated from actual intent analysis
      timestamp: Date.now(),
      success: status === 'success',
    };

    this.history.unshift(entry);

    // Limit history size
    if (this.history.length > this.maxHistory) {
      this.history = this.history.slice(0, this.maxHistory);
    }

    this.updateHistoryDisplay();
    this.saveHistory();
  }

  /**
   * Update history display
   */
  private updateHistoryDisplay(): void {
    const list = this.panel.getElementById('zoteroclaw-command-history');
    if (!list) return;

    // Clear existing items
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    if (this.history.length === 0) {
      const emptyItem = this.panel.createElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createElement('label');
      emptyLabel.setAttribute('value', 'No commands executed yet');
      emptyLabel.setAttribute('style', 'color: gray; text-align: center; padding: 30px;');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    // Add history entries
    this.history.forEach((entry, index) => {
      const item = this.panel.createElement('richlistitem');
      item.setAttribute('data-command', entry.input);

      const vbox = this.panel.createElement('vbox');

      // Command text
      const cmdLabel = this.panel.createElement('label');
      cmdLabel.setAttribute('value', entry.input.substring(0, 100) + (entry.input.length > 100 ? '...' : ''));
      cmdLabel.setAttribute('style', 'font-weight: bold;');
      vbox.appendChild(cmdLabel);

      // Metadata row
      const metaBox = this.panel.createElement('hbox');

      const timeLabel = this.panel.createElement('label');
      const date = new Date(entry.timestamp);
      timeLabel.setAttribute('value', this.formatTime(date));
      timeLabel.setAttribute('style', 'color: gray; font-size: smaller;');

      const statusLabel = this.panel.createElement('label');
      statusLabel.setAttribute('value', entry.success ? '✓ Success' : '✗ Failed');
      statusLabel.setAttribute('style', `color: ${entry.success ? 'green' : 'red'}; font-size: smaller; margin-left: 10px;`);

      metaBox.appendChild(timeLabel);
      metaBox.appendChild(statusLabel);
      vbox.appendChild(metaBox);

      item.appendChild(vbox);
      list.appendChild(item);
    });
  }

  /**
   * Format time for display
   */
  private formatTime(date: Date): string {
    const now = new Date();
    const diff = now.getTime() - date.getTime();

    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return date.toLocaleDateString();
  }

  /**
   * Clear command history
   */
  private clearHistory(): void {
    this.history = [];
    this.updateHistoryDisplay();
    this.saveHistory();
    log('[CommandInput] History cleared');
  }

  /**
   * Save history to preferences
   */
  private saveHistory(): void {
    try {
      setPref('command.history', JSON.stringify(this.history.slice(0, 20)));
    } catch (e) {
      logError('[CommandInput] Failed to save history:', e);
    }
  }

  /**
   * Load history from preferences
   */
  private loadHistory(): void {
    try {
      const saved = getPref('command.history') as string;
      if (saved) {
        this.history = JSON.parse(saved);
        this.updateHistoryDisplay();
      }
    } catch (e) {
      logError('[CommandInput] Failed to load history:', e);
    }
  }

  /**
   * Show execution result inline in panel
   */
  private showResult(result: any): void {
    const resultContent = this.panel.getElementById('zoteroclaw-result-content');
    if (!resultContent) return;

    // Clear existing
    while (resultContent.firstChild) {
      resultContent.removeChild(resultContent.firstChild);
    }

    const content = result.content || 'Command completed';
    const isSuccess = result.success !== false;

    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('style', `padding: 8px; border-left: 3px solid ${isSuccess ? '#4caf50' : '#f44336'}; background: ${isSuccess ? '#f1f8f1' : '#fef1f1'}; margin-bottom: 4px;`);

    const icon = this.panel.createElement('label');
    icon.setAttribute('value', isSuccess ? '✓' : '✗');
    icon.setAttribute('style', `color: ${isSuccess ? '#4caf50' : '#f44336'}; font-weight: bold; margin-right: 8px;`);

    const text = this.panel.createElement('label');
    text.setAttribute('value', content.substring(0, 500) + (content.length > 500 ? '...' : ''));
    text.setAttribute('style', 'flex: 1; white-space: pre-wrap;');

    hbox.appendChild(icon);
    hbox.appendChild(text);
    resultContent.appendChild(hbox);

    if (result.error) {
      const errorLabel = this.panel.createElement('label');
      errorLabel.setAttribute('value', `Error: ${result.error}`);
      errorLabel.setAttribute('style', 'color: #d32f2f; font-size: smaller; margin-top: 4px;');
      resultContent.appendChild(errorLabel);
    }
  }

  /**
   * Show error message inline in panel
   */
  private showError(message: string): void {
    this.showResult({ content: message, success: false, error: message });
  }

  /**
   * Get color for intent type
   */
  private getIntentColor(intentType: string): string {
    const colors: Record<string, string> = {
      search: '#2196f3',
      organize: '#4caf50',
      export: '#ff9800',
      analyze: '#9c27b0',
      'create-note': '#00bcd4',
      'update-item': '#3f51b5',
      'batch-tag': '#8bc34a',
      summarize: '#673ab7',
      'duplicate-check': '#f44336',
      cite: '#e91e63',
      download: '#009688',
      unknown: '#9e9e9e',
    };
    return colors[intentType] || '#9e9e9e';
  }

  /**
   * Toggle panel visibility
   */
  toggle(): void {
    const panel = this.panel.getElementById('zoteroclaw-command-panel');
    if (panel) {
      const isHidden = panel.getAttribute('hidden') === 'true';
      panel.setAttribute('hidden', String(!isHidden));
      log(`[CommandInput] Panel ${isHidden ? 'shown' : 'hidden'}`);
    }
  }

  /**
   * Focus the input field
   */
  focus(): void {
    const input = this.panel.getElementById('zoteroclaw-command-input') as HTMLInputElement;
    if (input) {
      input.focus();
    }
  }
}

// Export singleton instance
export default new CommandInput();
