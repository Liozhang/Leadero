/**
 * ClaudeCodeSettings - UI for Claude Code integration
 *
 * Provides preferences panel for Claude Code settings synchronization.
 *
 * @module ui/claude/ClaudeCodeSettings
 */

import ClaudeCodeAdapter from '../../core/claude/ClaudeCodeAdapter';
import ConfigManager, { ConfigSource } from '../../utils/config/ConfigManager';

import { getPref, setPref } from '../../utils/prefs';
import { getString } from '../../utils/locale';

export class ClaudeCodeSettings {
  private doc: Document | null = null;

  initialize(document: Document): void {
    this.doc = document;
    this.setupUI();
    this.bindEvents();
  }

  private setupUI(): void {
    if (!this.doc) return;

    // Check if Claude Code section already exists
    if (this.doc.getElementById('zoteroclaw-claudecode-section')) {
      return;
    }

    const section = this.doc.createElement('vbox');
    section.id = 'zoteroclaw-claudecode-section';
    section.setAttribute('style', 'padding: 15px;');

    const header = this.doc.createElement('label');
    header.setAttribute('value', getString("claudecode-section-title"));
    header.setAttribute('style', 'font-size: 14px; font-weight: bold; margin-bottom: 10px;');
    section.appendChild(header);

    const statusBox = this.createStatusBox();
    section.appendChild(statusBox);

    const sourcesBox = this.createConfigSourcesBox();
    section.appendChild(sourcesBox);

    const optionsBox = this.createImportOptions();
    section.appendChild(optionsBox);

    const actionsBox = this.createActionsBox();
    section.appendChild(actionsBox);

    const skillsBox = this.createSkillsBox();
    section.appendChild(skillsBox);

    const prefsPane = this.doc.getElementById('zotero-prefpane-zoteroclaw-advanced');
    if (prefsPane) {
      prefsPane.appendChild(section);
    }

  }

  private createStatusBox(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', getString("claudecode-connection-status"));
    groupbox.appendChild(caption);

    const hbox = this.doc.createElement('hbox');
    hbox.setAttribute('align', 'center');

    const statusIcon = this.doc.createElement('image');
    statusIcon.id = 'zoteroclaw-cc-status-icon';
    statusIcon.setAttribute('width', '16');
    statusIcon.setAttribute('height', '16');

    const statusLabel = this.doc.createElement('label');
    statusLabel.id = 'zoteroclaw-cc-status-label';
    statusLabel.setAttribute('value', getString("claudecode-checking"));

    const pathLabel = this.doc.createElement('label');
    pathLabel.id = 'zoteroclaw-cc-path-label';
    pathLabel.setAttribute('style', 'color: gray; margin-left: 10px;');

    hbox.appendChild(statusIcon);
    hbox.appendChild(statusLabel);
    hbox.appendChild(pathLabel);
    groupbox.appendChild(hbox);

    const refreshBtn = this.doc.createElement('button');
    refreshBtn.setAttribute('label', getString("claudecode-check-status"));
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
    caption.setAttribute('label', getString("claudecode-api-sources"));
    groupbox.appendChild(caption);

    const vbox = this.doc.createElement('vbox');
    vbox.id = 'zoteroclaw-cc-sources-box';
    vbox.setAttribute('style', 'padding: 10px;');

    const header = this.doc.createElement('label');
    header.setAttribute('value', getString("claudecode-priority-hint"));
    header.setAttribute('style', 'font-style: italic; color: gray; margin-bottom: 10px;');
    vbox.appendChild(header);

    const reloadBtn = this.doc.createElement('button');
    reloadBtn.setAttribute('label', getString("claudecode-reload-config"));
    reloadBtn.setAttribute('style', 'margin-bottom: 10px;');
    reloadBtn.addEventListener('click', () => this.reloadConfig());
    vbox.appendChild(reloadBtn);

    const sourcesList = this.doc.createElement('richlistbox');
    sourcesList.id = 'zoteroclaw-cc-sources-list';
    sourcesList.setAttribute('style', 'min-height: 150px; max-height: 300px;');
    vbox.appendChild(sourcesList);

    groupbox.appendChild(vbox);
    return groupbox;
  }

  private createImportOptions(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', getString("claudecode-import-settings"));
    groupbox.appendChild(caption);

    const vbox = this.doc.createElement('vbox');

    // Checkbox: Enable integration
    const enableCheck = this.createCheckbox(
      'zoteroclaw-cc-enabled',
      getString("claudecode-enable-integration"),
      getPref('claudeCode.enabled') || false
    );
    enableCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.enabled', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(enableCheck);

    // Checkbox: Import config
    const configCheck = this.createCheckbox(
      'zoteroclaw-cc-import-config',
      getString("claudecode-import-config"),
      getPref('claudeCode.importConfig') || true
    );
    configCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.importConfig', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(configCheck);

    // Checkbox: Import skills
    const skillsCheck = this.createCheckbox(
      'zoteroclaw-cc-import-skills',
      getString("claudecode-import-skills"),
      getPref('claudeCode.importSkills') || true
    );
    skillsCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.importSkills', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(skillsCheck);

    // Checkbox: Import soul
    const soulCheck = this.createCheckbox(
      'zoteroclaw-cc-import-soul',
      getString("claudecode-import-soul"),
      getPref('claudeCode.importSoul') || false
    );
    soulCheck.addEventListener('command', (e: Event) => {
      setPref('claudeCode.importSoul', (e.target as HTMLInputElement).checked);
    });
    vbox.appendChild(soulCheck);

    groupbox.appendChild(vbox);
    return groupbox;
  }

  private createActionsBox(): any {
    const groupbox = this.doc.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-bottom: 10px;');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', getString("claudecode-actions"));
    groupbox.appendChild(caption);

    const hbox = this.doc.createElement('hbox');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'padding: 5px;');

    const importBtn = this.doc.createElement('button');
    importBtn.setAttribute('label', getString("claudecode-import-btn"));
    importBtn.id = 'zoteroclaw-cc-import';
    importBtn.addEventListener('click', () => this.performImport());
    hbox.appendChild(importBtn);

    const testBtn = this.doc.createElement('button');
    testBtn.setAttribute('label', getString("claudecode-test-connection"));
    testBtn.id = 'zoteroclaw-cc-test';
    testBtn.addEventListener('click', () => this.testConnection());
    hbox.appendChild(testBtn);

    groupbox.appendChild(hbox);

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

  private createSkillsBox(): any {
    const groupbox = this.doc.createElement('groupbox');

    const caption = this.doc.createElement('caption');
    caption.setAttribute('label', getString("claudecode-imported-skills"));
    groupbox.appendChild(caption);

    const listbox = this.doc.createElement('richlistbox');
    listbox.id = 'zoteroclaw-cc-skills-list';
    listbox.setAttribute('style', 'min-height: 100px;');

    const emptyItem = this.doc.createElement('richlistitem');
    emptyItem.setAttribute('disabled', 'true');
    const emptyLabel = this.doc.createElement('label');
    emptyLabel.setAttribute('value', getString("claudecode-no-skills-yet"));
    emptyLabel.setAttribute('style', 'color: gray; text-align: center;');
    emptyItem.appendChild(emptyLabel);
    listbox.appendChild(emptyItem);

    groupbox.appendChild(listbox);
    return groupbox;
  }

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

  private bindEvents(): void {
    setTimeout(() => this.checkStatus(), 500);
    // Load and display config sources
    setTimeout(() => this.updateSourcesDisplay(), 1000);
  }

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
        statusLabel.setAttribute('value', getString("claudecode-detected"));
        statusLabel.setAttribute('style', 'color: green; font-weight: bold;');
        pathLabel.setAttribute('value', `Config: ${status.configPath}`);
        pathLabel.setAttribute('style', 'color: gray;');

        const skillsList = this.doc.getElementById('zoteroclaw-cc-skills-list');
        if (skillsList && status.skillsCount > 0) {
          this.updateSkillsList(status.skillsCount);
        }

      } else {
        statusIcon.setAttribute('src', 'chrome://zoteroclaw/skin/warning.png');
        statusLabel.setAttribute('value', getString("claudecode-not-found"));
        statusLabel.setAttribute('style', 'color: orange;');
        pathLabel.setAttribute('value', '~/.claude/ not accessible');
        pathLabel.setAttribute('style', 'color: gray;');
      }
    } catch (error: any) {
      statusIcon.setAttribute('src', 'chrome://zoteroclaw/skin/error.png');
      statusLabel.setAttribute('value', getString("claudecode-status-failed"));
      statusLabel.setAttribute('style', 'color: red;');
      pathLabel.setAttribute('value', '');
    }
  }

  private async reloadConfig(): Promise<void> {
    if (!this.doc) return;

    const resultLabel = this.doc.getElementById('zoteroclaw-cc-result') as HTMLLabelElement;
    resultLabel.setAttribute('value', getString("claudecode-reloading"));
    resultLabel.setAttribute('style', 'color: #1976d2;');

    try {
      await ConfigManager.reloadClaudeCodeSettings();

      await this.updateSourcesDisplay();

      resultLabel.setAttribute('value', getString("claudecode-reload-success"));
      resultLabel.setAttribute('style', 'color: green;');

    } catch (error: any) {
      resultLabel.setAttribute('value', getString("claudecode-reload-failed"));
      resultLabel.setAttribute('style', 'color: red;');
    }
  }

  private async updateSourcesDisplay(): Promise<void> {
    if (!this.doc) return;

    const sourcesList = this.doc.getElementById('zoteroclaw-cc-sources-list') as any;
    if (!sourcesList) return;

    while (sourcesList.firstChild) {
      sourcesList.removeChild(sourcesList.firstChild);
    }

    // Get all API keys with their sources
    const apiKeys = await ConfigManager.getAllApiKeys();

    if (Object.keys(apiKeys).length === 0) {
      const emptyItem = this.doc.createElement('richlistitem');
      const emptyLabel = this.doc.createElement('label');
      emptyLabel.setAttribute('value', getString("claudecode-no-api-keys"));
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

      const nameLabel = this.doc.createElement('label');
      nameLabel.setAttribute('value', provider.toUpperCase());
      nameLabel.setAttribute('style', 'font-weight: bold; width: 100px;');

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

  }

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

  private maskApiKey(key: string): string {
    if (!key || key.length < 10) {
      return '***';
    }
    return key.substring(0, 8) + '...' + key.substring(key.length - 4);
  }

  private async performImport(): Promise<void> {
    if (!this.doc) return;

    const resultLabel = this.doc.getElementById('zoteroclaw-cc-result') as HTMLLabelElement;
    resultLabel.setAttribute('value', getString("claudecode-importing"));
    resultLabel.setAttribute('style', 'color: #1976d2;');

    try {
      const status = await ClaudeCodeAdapter.runFullImport();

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

      await this.checkStatus();

    } catch (error: any) {
      resultLabel.setAttribute('value', getString("claudecode-import-failed", { args: { error: error.message } }));
      resultLabel.setAttribute('style', 'color: red;');
    }
  }

  private async testConnection(): Promise<void> {
    if (!this.doc) return;

    const resultLabel = this.doc.getElementById('zoteroclaw-cc-result') as HTMLLabelElement;
    resultLabel.setAttribute('value', getString("claudecode-testing-connection"));

    try {
      const isAvailable = await ClaudeCodeAdapter.isAvailable();

      if (isAvailable) {
        const status = await ClaudeCodeAdapter.getStatus();
        resultLabel.setAttribute('value', getString("claudecode-connected", { args: { skillsCount: status.skillsCount, hasConfig: String(status.hasConfig) } }));
        resultLabel.setAttribute('style', 'color: green;');
      } else {
        resultLabel.setAttribute('value', getString("claudecode-connection-failed"));
        resultLabel.setAttribute('style', 'color: orange;');
      }
    } catch (error: any) {
      resultLabel.setAttribute('value', getString("claudecode-test-failed", { args: { error: error.message } }));
      resultLabel.setAttribute('style', 'color: red;');
    }
  }

  private updateSkillsList(count: number): void {
    if (!this.doc) return;

    const skillsList = this.doc.getElementById('zoteroclaw-cc-skills-list');
    if (!skillsList) return;

    while (skillsList.firstChild) {
      skillsList.removeChild(skillsList.firstChild);
    }

    const countItem = this.doc.createElement('richlistitem');
    const countLabel = this.doc.createElement('label');
    countLabel.setAttribute('value', getString("claudecode-skills-available", { args: { count } }));
    countLabel.setAttribute('style', 'color: green; font-weight: bold;');
    countItem.appendChild(countLabel);
    skillsList.appendChild(countItem);
  }
}

export default new ClaudeCodeSettings();
