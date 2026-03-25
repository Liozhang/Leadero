/**
 * ClaudeCodeSettings - UI for Claude Code integration
 *
 * Provides preferences panel for Claude Code settings synchronization.
 *
 * @module ui/claude/ClaudeCodeSettings
 */

import ClaudeCodeAdapter from '../../core/claude/ClaudeCodeAdapter';
import ConfigManager, { ConfigSource } from '../../utils/config/ConfigManager';
import { log, logError } from '../../utils/logger';
import { getPref, setPref } from '../../utils/prefs';

/**
 * Claude Code integration settings UI
 */
export class ClaudeCodeSettings {
  private doc: Document | null = null;

  /**
   * Initialize settings UI
   */
  initialize(document: Document): void {
    this.doc = document;
    this.setupUI();
    this.bindEvents();
  }

  /**
   * Set up UI elements
   */
  private setupUI(): void {
    if (!this.doc) return;

    // Check if Claude Code section already exists
    if (this.doc.getElementById('zoteroclaw-claudecode-section')) {
      return;
    }

    // Create main section
    const section = this.doc.createElement('vbox');
    section.id = 'zoteroclaw-claudecode-section';
    section.setAttribute('style', 'padding: 15px;');

    // Header
    const header = this.doc.createElement('label');
    header.setAttribute('value', 'Claude Code Integration');
    header.setAttribute('style', 'font-size: 14px; font-weight: bold; margin-bottom: 10px;');
    section.appendChild(header);

    // Status display
    const statusBox = this.createStatusBox();
    section.appendChild(statusBox);

    // Config sources display
    const sourcesBox = this.createConfigSourcesBox();
    section.appendChild(sourcesBox);

    // Import options
    const optionsBox = this.createImportOptions();
    section.appendChild(optionsBox);

    // Action buttons
    const actionsBox = this.createActionsBox();
    section.appendChild(actionsBox);

    // Skills list
    const skillsBox = this.createSkillsBox();
    section.appendChild(skillsBox);

    // Add to preferences pane
    const prefsPane = this.doc.getElementById('zotero-prefpane-zoteroclaw-advanced');
    if (prefsPane) {
      prefsPane.appendChild(section);
    }

    log('[ClaudeCodeSettings] UI initialized');
  }

  /**
   * Create status display box
   */
  private createStatusBox(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', 'Connection Status');
    groupbox.appendChild(caption);

    const hbox = this.doc.createElement('hbox');
    hbox.setAttribute('align', 'center');

    const statusIcon = this.doc.createElement('image');
    statusIcon.id = 'zoteroclaw-cc-status-icon';
    statusIcon.setAttribute('width', '16');
    statusIcon.setAttribute('height', '16');

    const statusLabel = this.doc.createElement('label');
    statusLabel.id = 'zoteroclaw-cc-status-label';
    statusLabel.setAttribute('value', 'Checking...');

    const pathLabel = this.doc.createElement('label');
    pathLabel.id = 'zoteroclaw-cc-path-label';
    pathLabel.setAttribute('style', 'color: gray; margin-left: 10px;');

    hbox.appendChild(statusIcon);
    hbox.appendChild(statusLabel);
    hbox.appendChild(pathLabel);
    groupbox.appendChild(hbox);

    // Refresh button
    const refreshBtn = this.doc.createElement('button');
    refreshBtn.setAttribute('label', 'Check Status');
    refreshBtn.id = 'zoteroclaw-cc-refresh';
    refreshBtn.addEventListener('click', () => this.checkStatus());
    groupbox.appendChild(refreshBtn);

    return groupbox;
  }

  /**
   * Create config sources display box
   * Shows where API keys are coming from (prefs, Claude Code, env vars)
   */
  private createConfigSourcesBox(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', 'API Configuration Sources');
    groupbox.appendChild(caption);

    const vbox = this.doc.createElement('vbox');
    vbox.id = 'zoteroclaw-cc-sources-box';
    vbox.setAttribute('style', 'padding: 10px;');

    // Add source info header
    const header = this.doc.createElement('label');
    header.setAttribute('value', 'Priority: Zotero Prefs → Claude Code → Environment Variables');
    header.setAttribute('style', 'font-style: italic; color: gray; margin-bottom: 10px;');
    vbox.appendChild(header);

    // Add reload button
    const reloadBtn = this.doc.createElement('button');
    reloadBtn.setAttribute('label', 'Reload Configuration');
    reloadBtn.setAttribute('style', 'margin-bottom: 10px;');
    reloadBtn.addEventListener('click', () => this.reloadConfig());
    vbox.appendChild(reloadBtn);

    // Add sources list
    const sourcesList = this.doc.createElement('richlistbox');
    sourcesList.id = 'zoteroclaw-cc-sources-list';
    sourcesList.setAttribute('style', 'min-height: 150px; max-height: 300px;');
    vbox.appendChild(sourcesList);

    groupbox.appendChild(vbox);
    return groupbox;
  }

  /**
   * Create import options box
   */
  private createImportOptions(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', 'Import Settings');
    groupbox.appendChild(caption);

    const vbox = this.doc.createElement('vbox');

    // Checkbox: Enable integration
    const enableCheck = this.createCheckbox(
      'zoteroclaw-cc-enabled',
      'Enable Claude Code integration',
      getPref('claudeCode.enabled') || false
    );
    enableCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.enabled', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(enableCheck);

    // Checkbox: Import config
    const configCheck = this.createCheckbox(
      'zoteroclaw-cc-import-config',
      'Import API configuration (API key, model, etc.)',
      getPref('claudeCode.importConfig') || true
    );
    configCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.importConfig', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(configCheck);

    // Checkbox: Import skills
    const skillsCheck = this.createCheckbox(
      'zoteroclaw-cc-import-skills',
      'Import skills from ~/.claude/skills/',
      getPref('claudeCode.importSkills') || true
    );
    skillsCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.importSkills', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(skillsCheck);

    // Checkbox: Import soul
    const soulCheck = this.createCheckbox(
      'zoteroclaw-cc-import-soul',
      'Import CLAUDE.md as a Soul',
      getPref('claudeCode.importSoul') || false
    );
    soulCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.importSoul', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(soulCheck);

    groupbox.appendChild(vbox);
    return groupbox;
  }

  /**
   * Create actions box
   */
  private createActionsBox(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', 'Actions');
    groupbox.appendChild(caption);

    const hbox = this.doc.createElement('hbox');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'padding: 5px;');

    // Import button
    const importBtn = this.doc.createElement('button');
    importBtn.setAttribute('label', 'Import from Claude Code');
    importBtn.id = 'zoteroclaw-cc-import';
    importBtn.addEventListener('click', () => this.performImport());
    hbox.appendChild(importBtn);

    // Test connection button
    const testBtn = this.doc.createElement('button');
    testBtn.setAttribute('label', 'Test Connection');
    testBtn.id = 'zoteroclaw-cc-test';
    testBtn.addEventListener('click', () => this.testConnection());
    hbox.appendChild(testBtn);

    groupbox.appendChild(hbox);

    // Result display
    const resultBox = this.doc.createElement('vbox');
    resultBox.setAttribute('style', 'margin-top: 10px;');

    const resultLabel = this.doc.createElement('label');
    resultLabel.id = 'zoteroclaw-cc-result';
    resultLabel.setAttribute('value', '');
    resultLabel.setAttribute('style', 'color: #1976d2;');
    resultBox.appendChild(resultLabel);

    groupbox.appendChild(resultBox);
    return groupbox;
  }

  /**
   * Create skills box
   */
  private createSkillsBox(): any {
    const groupbox = this.doc.createElement('groupbox');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', 'Imported Skills');
    groupbox.appendChild(caption);

    const listbox = this.doc.createElement('richlistbox');
    listbox.id = 'zoteroclaw-cc-skills-list';
    listbox.setAttribute('style', 'min-height: 100px;');

    // Empty state
    const emptyItem = this.doc.createElement('richlistitem');
    emptyItem.setAttribute('disabled', 'true');
    const emptyLabel = this.doc.createElement('label');
    emptyLabel.setAttribute('value', 'No skills imported yet. Click "Import from Claude Code" to start.');
    emptyLabel.setAttribute('style', 'color: gray; text-align: center;');
    emptyItem.appendChild(emptyLabel);
    listbox.appendChild(emptyItem);

    groupbox.appendChild(listbox);
    return groupbox;
  }

  /**
   * Create checkbox with label
   */
  private createCheckbox(id: string, label: string, checked: boolean): any {
    const hbox = this.doc.createElement('hbox');
    hbox.setAttribute('align', 'center');

    const checkbox = this.doc.createElement('checkbox');
    checkbox.id = id;
    checkbox.setAttribute('label', label);
    checkbox.setAttribute('checked', String(checked));

    hbox.appendChild(checkbox);
    return hbox;
  }

  /**
   * Bind event handlers
   */
  private bindEvents(): void {
    // Status check on load
    setTimeout(() => this.checkStatus(), 500);
    // Load and display config sources
    setTimeout(() => this.updateSourcesDisplay(), 1000);
  }

  /**
   * Check Claude Code availability
   */
  private async checkStatus(): Promise<void> {
    if (!this.doc) return;

    const statusIcon = this.doc.getElementById('zoteroclaw-cc-status-icon') as HTMLImageElement;
    const statusLabel = this.doc.getElementById('zoteroclaw-cc-status-label') as HTMLLabelElement;
    const pathLabel = this.doc.getElementById('zoteroclaw-cc-path-label') as HTMLLabelElement;

    try {
      const isAvailable = await ClaudeCodeAdapter.isAvailable();

      if (isAvailable) {
        const status = await ClaudeCodeAdapter.getStatus();

        statusIcon.setAttribute('src', 'chrome://zoteroclaw/skin/check.png');
        statusLabel.setAttribute('value', 'Claude Code detected');
        statusLabel.setAttribute('style', 'color: green; font-weight: bold;');
        pathLabel.setAttribute('value', `Config: ${status.configPath}`);
        pathLabel.setAttribute('style', 'color: gray;');

        // Update skills count
        const skillsList = this.doc.getElementById('zoteroclaw-cc-skills-list');
        if (skillsList && status.skillsCount > 0) {
          this.updateSkillsList(status.skillsCount);
        }

        log('[ClaudeCodeSettings] Status: Available');
      } else {
        statusIcon.setAttribute('src', 'chrome://zoteroclaw/skin/warning.png');
        statusLabel.setAttribute('value', 'Claude Code not found');
        statusLabel.setAttribute('style', 'color: orange;');
        pathLabel.setAttribute('value', '~/.claude/ not accessible');
        pathLabel.setAttribute('style', 'color: gray;');
        log('[ClaudeCodeSettings] Status: Not available');
      }
    } catch (error: any) {
      statusIcon.setAttribute('src', 'chrome://zoteroclaw/skin/error.png');
      statusLabel.setAttribute('value', 'Status check failed');
      statusLabel.setAttribute('style', 'color: red;');
      pathLabel.setAttribute('value', '');
      logError('[ClaudeCodeSettings] Status check failed:', error);
    }
  }

  /**
   * Reload configuration and update sources display
   */
  private async reloadConfig(): Promise<void> {
    if (!this.doc) return;

    const resultLabel = this.doc.getElementById('zoteroclaw-cc-result') as HTMLLabelElement;
    resultLabel.setAttribute('value', 'Reloading configuration...');
    resultLabel.setAttribute('style', 'color: #1976d2;');

    try {
      // Reload Claude Code settings
      await ConfigManager.reloadClaudeCodeSettings();

      // Update sources display
      await this.updateSourcesDisplay();

      resultLabel.setAttribute('value', 'Configuration reloaded successfully');
      resultLabel.setAttribute('style', 'color: green;');

      log('[ClaudeCodeSettings] Configuration reloaded');
    } catch (error: any) {
      resultLabel.setAttribute('value', 'Failed to reload configuration');
      resultLabel.setAttribute('style', 'color: red;');
      logError('[ClaudeCodeSettings] Failed to reload config:', error);
    }
  }

  /**
   * Update sources display with current configuration
   */
  private async updateSourcesDisplay(): Promise<void> {
    if (!this.doc) return;

    const sourcesList = this.doc.getElementById('zoteroclaw-cc-sources-list') as any;
    if (!sourcesList) return;

    // Clear existing items
    while (sourcesList.firstChild) {
      sourcesList.removeChild(sourcesList.firstChild);
    }

    // Get all API keys with their sources
    const apiKeys = await ConfigManager.getAllApiKeys();

    if (Object.keys(apiKeys).length === 0) {
      // Add empty state item
      const emptyItem = this.doc.createElement('richlistitem');
      const emptyLabel = this.doc.createElement('label');
      emptyLabel.setAttribute('value', 'No API keys configured (set in Zotero Prefs, Claude Code, or env vars)');
      emptyLabel.setAttribute('style', 'color: gray; font-style: italic;');
      emptyItem.appendChild(emptyLabel);
      sourcesList.appendChild(emptyItem);
      return;
    }

    // Add each provider with its source
    for (const [provider, config] of Object.entries(apiKeys)) {
      const item = this.doc.createElement('richlistitem');

      const hbox = this.doc.createElement('hbox');
      hbox.setAttribute('align', 'center');

      // Provider name
      const nameLabel = this.doc.createElement('label');
      nameLabel.setAttribute('value', provider.toUpperCase());
      nameLabel.setAttribute('style', 'font-weight: bold; width: 100px;');

      // Source badge
      const sourceLabel = this.doc.createElement('label');
      const sourceText = this.getSourceDisplayName(config.source);
      sourceLabel.setAttribute('value', sourceText);
      sourceLabel.setAttribute('style', this.getSourceColor(config.source) + ' margin-left: 10px; margin-right: 10px;');

      // Key preview (masked)
      const keyPreview = this.doc.createElement('label');
      const maskedKey = this.maskApiKey(config.value);
      keyPreview.setAttribute('value', maskedKey);
      keyPreview.setAttribute('style', 'color: gray; flex: 1;');

      hbox.appendChild(nameLabel);
      hbox.appendChild(sourceLabel);
      hbox.appendChild(keyPreview);
      item.appendChild(hbox);
      sourcesList.appendChild(item);
    }

    log('[ClaudeCodeSettings] Sources display updated');
  }

  /**
   * Get display name for config source
   */
  private getSourceDisplayName(source: ConfigSource): string {
    switch (source) {
      case ConfigSource.PREFS:
        return '⭐ Zotero Prefs';
      case ConfigSource.CLAUDE_CODE:
        return '🤖 Claude Code';
      case ConfigSource.ENV_VAR:
        return '🌍 Environment';
      case ConfigSource.DEFAULT:
        return '📋 Default';
      default:
        return 'Unknown';
    }
  }

  /**
   * Get color for config source
   */
  private getSourceColor(source: ConfigSource): string {
    switch (source) {
      case ConfigSource.PREFS:
        return 'color: #4caf50;'; // Green (highest priority)
      case ConfigSource.CLAUDE_CODE:
        return 'color: #2196f3;'; // Blue
      case ConfigSource.ENV_VAR:
        return 'color: #ff9800;'; // Orange
      case ConfigSource.DEFAULT:
        return 'color: gray;';
      default:
        return 'color: gray;';
    }
  }

  /**
   * Mask API key for display
   */
  private maskApiKey(key: string): string {
    if (!key || key.length < 10) {
      return '***';
    }
    return key.substring(0, 8) + '...' + key.substring(key.length - 4);
  }

  /**
   * Perform import from Claude Code
   */
  private async performImport(): Promise<void> {
    if (!this.doc) return;

    const resultLabel = this.doc.getElementById('zoteroclaw-cc-result') as HTMLLabelElement;
    resultLabel.setAttribute('value', 'Importing...');
    resultLabel.setAttribute('style', 'color: #1976d2;');

    try {
      const status = await ClaudeCodeAdapter.runFullImport();

      // Build result message
      const message = `
Claude Code 导入结果:
- 状态: ${status.claudeCodeInstalled ? '已连接' : '未找到'}
- 配置: ${status.configImported ? '已导入' : '跳过'}
- Soul: ${status.soulImported ? '已导入' : '跳过'}
- Skills: ${status.skillsImported} 个
${status.errors.length > 0 ? '错误:\n' + status.errors.join('\n') : ''}
      `.trim();

      resultLabel.setAttribute('value', message);
      resultLabel.setAttribute('style', status.errors.length > 0 ? 'color: orange;' : 'color: green;');

      // Update skills list if any were imported
      if (status.skillsImported > 0) {
        this.updateSkillsList(status.skillsImported);
      }

      // Refresh status
      await this.checkStatus();

      log('[ClaudeCodeSettings] Import completed:', status);
    } catch (error: any) {
      resultLabel.setAttribute('value', 'Import failed: ' + error.message);
      resultLabel.setAttribute('style', 'color: red;');
      logError('[ClaudeCodeSettings] Import failed:', error);
    }
  }

  /**
   * Test connection to Claude Code
   */
  private async testConnection(): Promise<void> {
    if (!this.doc) return;

    const resultLabel = this.doc.getElementById('zoteroclaw-cc-result') as HTMLLabelElement;
    resultLabel.setAttribute('value', 'Testing connection...');

    try {
      const isAvailable = await ClaudeCodeAdapter.isAvailable();

      if (isAvailable) {
        const status = await ClaudeCodeAdapter.getStatus();
        resultLabel.setAttribute('value', `Connected! Found ${status.skillsCount} skills, config: ${status.hasConfig}`);
        resultLabel.setAttribute('style', 'color: green;');
      } else {
        resultLabel.setAttribute('value', 'Connection failed: Claude Code not found');
        resultLabel.setAttribute('style', 'color: orange;');
      }
    } catch (error: any) {
      resultLabel.setAttribute('value', 'Connection test failed: ' + error.message);
      resultLabel.setAttribute('style', 'color: red;');
    }
  }

  /**
   * Update skills list display
   */
  private updateSkillsList(count: number): void {
    if (!this.doc) return;

    const skillsList = this.doc.getElementById('zoteroclaw-cc-skills-list');
    if (!skillsList) return;

    // Clear existing items
    while (skillsList.firstChild) {
      skillsList.removeChild(skillsList.firstChild);
    }

    // Add count item
    const countItem = this.doc.createElement('richlistitem');
    const countLabel = this.doc.createElement('label');
    countLabel.setAttribute('value', `${count} skills available from Claude Code`);
    countLabel.setAttribute('style', 'color: green; font-weight: bold;');
    countItem.appendChild(countLabel);
    skillsList.appendChild(countItem);
  }
}

export default new ClaudeCodeSettings();
