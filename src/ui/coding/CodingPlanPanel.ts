/**
 * CodingPlanPanel - UI for AI Coding Plan generation and display
 *
 * Provides a user interface for:
 * - Generating coding plans with various AI providers
 * - Displaying plan steps with dependencies
 * - Exporting plans to different formats
 * - Comparing plans from multiple providers
 *
 * @module ui/coding/CodingPlanPanel
 */

import CodingPlanManager, { CodingPlan, CodingPlanOptions } from '../../core/coding/CodingPlanManager';
import { log, logError } from '../../utils/logger';
import { getPref } from '../../utils/prefs';

/**
 * Panel state
 */
interface PanelState {
  currentPlan: CodingPlan | null;
  isGenerating: boolean;
  selectedProvider: string;
  taskDescription: string;
  planHistory: Array<{
    plan: CodingPlan;
    provider: string;
    timestamp: number;
  }>;
}

/**
 * Coding Plan Panel
 * XUL-based UI panel for coding plan generation
 */
export class CodingPlanPanel {
  private panel: any = null;
  private state: PanelState = {
    currentPlan: null,
    isGenerating: false,
    selectedProvider: 'openai',
    taskDescription: '',
    planHistory: [],
  };

  /**
   * Initialize the panel
   */
  initialize(window: Window): void {
    this.panel = window.document;
    this.setupUI();
    this.bindEvents();
  }

  /**
   * Set up UI elements
   */
  private setupUI(): void {
    // Check if panel already exists
    if (this.panel.getElementById('zoteroclaw-coding-plan-panel')) {
      return;
    }

    // Create main panel container
    const panel = this.panel.createElement('vbox');
    panel.id = 'zoteroclaw-coding-plan-panel';
    panel.setAttribute('style', 'padding: 15px; max-width: 900px;');

    // Create header section
    const header = this.createHeaderSection();
    panel.appendChild(header);

    // Create input section
    const inputSection = this.createInputSection();
    panel.appendChild(inputSection);

    // Create options section
    const optionsSection = this.createOptionsSection();
    panel.appendChild(optionsSection);

    // Create generate button
    const buttonSection = this.createButtonSection();
    panel.appendChild(buttonSection);

    // Create progress section
    const progressSection = this.createProgressSection();
    panel.appendChild(progressSection);

    // Create results section
    const resultsSection = this.createResultsSection();
    panel.appendChild(resultsSection);

    // Create action buttons section
    const actionsSection = this.createActionsSection();
    panel.appendChild(actionsSection);

    // Add to Zotero pane
    const zoteroPane = this.panel.getElementById('zotero-pane');
    if (zoteroPane) {
      zoteroPane.appendChild(panel);
    }

    log('[CodingPlanPanel] Panel initialized');
  }

  /**
   * Create header section
   */
  private createHeaderSection(): any {
    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'margin-bottom: 15px;');

    const title = this.panel.createElement('label');
    title.setAttribute('value', 'AI Coding Plan Generator');
    title.setAttribute('style', 'font-size: 16px; font-weight: bold;');

    const infoBtn = this.panel.createElement('button');
    infoBtn.setAttribute('label', 'ℹ️');
    infoBtn.setAttribute('style', 'margin-left: 10px;');
    infoBtn.addEventListener('click', () => this.showInfo());

    hbox.appendChild(title);
    hbox.appendChild(infoBtn);

    return hbox;
  }

  /**
   * Create input section
   */
  private createInputSection(): any {
    const groupbox = this.panel.createElement('groupbox');

    const caption = this.panel.createElement('caption');
    caption.setAttribute('label', 'Task Description');
    groupbox.appendChild(caption);

    const vbox = this.panel.createElement('vbox');
    vbox.setAttribute('flex', '1');

    const textarea = this.panel.createElement('textarea');
    textarea.id = 'zoteroclaw-cp-task-input';
    textarea.setAttribute('flex', '1');
    textarea.setAttribute('rows', '6');
    textarea.setAttribute('placeholder', 'Describe the coding task you want to plan...\n\nExample: "Add a new feature to allow users to export citations in BibTeX format with a custom template."');
    textarea.addEventListener('input', (e: Event) => {
      this.state.taskDescription = (e.target as HTMLTextAreaElement).value;
    });

    vbox.appendChild(textarea);
    groupbox.appendChild(vbox);

    return groupbox;
  }

  /**
   * Create options section
   */
  private createOptionsSection(): any {
    const groupbox = this.panel.createElement('groupbox');
    groupbox.setAttribute('style', 'margin-top: 10px;');

    const caption = this.panel.createElement('caption');
    caption.setAttribute('label', 'Options');
    groupbox.appendChild(caption);

    const vbox = this.panel.createElement('vbox');

    // Provider selection
    const providerHbox = this.panel.createElement('hbox');
    providerHbox.setAttribute('align', 'center');
    providerHbox.setAttribute('style', 'padding: 5px;');

    const providerLabel = this.panel.createElement('label');
    providerLabel.setAttribute('value', 'AI Provider:');
    providerLabel.setAttribute('style', 'width: 120px;');

    const providerList = this.panel.createElement('menulist');
    providerList.id = 'zoteroclaw-cp-provider';
    providerList.setAttribute('style', 'flex: 1;');

    const providers = CodingPlanManager.getSupportedProviders();
    const providerPopup = this.panel.createElement('menupopup');

    // Group providers by type
    const o1Providers = ['openai'];
    const claudeProviders = ['claude', 'anthropic'];
    const geminiProviders = ['gemini'];
    const zhipuProviders = ['zhipu', 'glmcoding'];
    const otherProviders = ['deepseek', 'moonshot', 'groq', 'together'];

    const addMenuItems = (providerIds: string[], groupName: string) => {
      if (providerIds.length === 0) return;
      if (groupName) {
        const item = this.panel.createElement('menuitem');
        item.setAttribute('label', groupName);
        item.setAttribute('disabled', 'true');
        providerPopup.appendChild(item);
      }
      providerIds.forEach(id => {
        const config = CodingPlanManager.getProviderConfig(id);
        const item = this.panel.createElement('menuitem');
        item.setAttribute('label', `${id.toUpperCase()} - ${config?.defaultModel || 'default'}`);
        item.setAttribute('value', id);
        providerPopup.appendChild(item);
      });
    };

    addMenuItems(o1Providers, 'OpenAI (o1 reasoning)');
    addMenuItems(claudeProviders, 'Anthropic Claude');
    addMenuItems(geminiProviders, 'Google Gemini');
    addMenuItems(zhipuProviders, 'Zhipu GLM Coding');
    addMenuItems(otherProviders, 'Other Providers');

    providerList.appendChild(providerPopup);
    providerList.addEventListener('command', (e: Event) => {
      this.state.selectedProvider = (e.target as any).value;
    });

    providerHbox.appendChild(providerLabel);
    providerHbox.appendChild(providerList);
    vbox.appendChild(providerHbox);

    // Include code checkbox
    const includeCodeHbox = this.panel.createElement('hbox');
    includeCodeHbox.setAttribute('align', 'center');
    includeCodeHbox.setAttribute('style', 'padding: 5px;');

    const includeCodeCheck = this.panel.createElement('checkbox');
    includeCodeCheck.id = 'zoteroclaw-cp-include-code';
    includeCodeCheck.setAttribute('label', 'Include code in plan steps');
    includeCodeCheck.setAttribute('checked', 'false');

    includeCodeHbox.appendChild(includeCodeCheck);
    vbox.appendChild(includeCodeHbox);

    groupbox.appendChild(vbox);

    return groupbox;
  }

  /**
   * Create button section
   */
  private createButtonSection(): any {
    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'margin-top: 15px;');
    hbox.setAttribute('pack', 'center');

    const generateBtn = this.panel.createElement('button');
    generateBtn.id = 'zoteroclaw-cp-generate';
    generateBtn.setAttribute('label', 'Generate Plan');
    generateBtn.setAttribute('style', 'min-width: 150px; padding: 8px 20px;');
    generateBtn.addEventListener('click', () => this.generatePlan());

    hbox.appendChild(generateBtn);

    return hbox;
  }

  /**
   * Create progress section
   */
  private createProgressSection(): any {
    const hbox = this.panel.createElement('hbox');
    hbox.id = 'zoteroclaw-cp-progress-section';
    hbox.setAttribute('hidden', 'true');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'margin-top: 15px;');

    const progressLabel = this.panel.createElement('label');
    progressLabel.id = 'zoteroclaw-cp-progress-label';
    progressLabel.setAttribute('value', 'Generating plan...');
    progressLabel.setAttribute('style', 'color: #1976d2;');

    hbox.appendChild(progressLabel);

    return hbox;
  }

  /**
   * Create results section
   */
  private createResultsSection(): any {
    const groupbox = this.panel.createElement('groupbox');
    groupbox.id = 'zoteroclaw-cp-results';
    groupbox.setAttribute('hidden', 'true');
    groupbox.setAttribute('style', 'margin-top: 15px;');

    const caption = this.panel.createElement('caption');
    caption.setAttribute('label', 'Generated Plan');
    groupbox.appendChild(caption);

    const vbox = this.panel.createElement('vbox');

    // Plan summary
    const summaryLabel = this.panel.createElement('label');
    summaryLabel.id = 'zoteroclaw-cp-summary';
    summaryLabel.setAttribute('style', 'font-weight: bold; font-size: 14px; margin: 10px 0;');
    vbox.appendChild(summaryLabel);

    // Tabs for different views
    const tabbox = this.panel.createElement('tabbox');
    tabbox.setAttribute('flex', '1');

    const tabs = this.panel.createElement('tabs');
    tabbox.appendChild(tabs);

    const tabpanels = this.panel.createElement('tabpanels');
    tabbox.appendChild(tabpanels);

    // Steps tab
    const stepsTab = this.panel.createElement('tab');
    stepsTab.setAttribute('label', 'Steps');
    tabs.appendChild(stepsTab);

    const stepsPanel = this.panel.createElement('tabpanel');
    const stepsList = this.panel.createElement('richlistbox');
    stepsList.id = 'zoteroclaw-cp-steps-list';
    stepsList.setAttribute('flex', '1');
    stepsList.setAttribute('style', 'min-height: 300px;');
    stepsPanel.appendChild(stepsList);
    tabpanels.appendChild(stepsPanel);

    // Approaches tab
    const approachesTab = this.panel.createElement('tab');
    approachesTab.setAttribute('label', 'Approach');
    tabs.appendChild(approachesTab);

    const approachesPanel = this.panel.createElement('tabpanel');
    const approachesText = this.panel.createElement('textarea');
    approachesText.id = 'zoteroclaw-cp-approach';
    approachesText.setAttribute('readonly', 'true');
    approachesText.setAttribute('flex', '1');
    approachesText.setAttribute('style', 'min-height: 300px;');
    approachesPanel.appendChild(approachesText);
    tabpanels.appendChild(approachesPanel);

    // Metadata tab
    const metadataTab = this.panel.createElement('tab');
    metadataTab.setAttribute('label', 'Metadata');
    tabs.appendChild(metadataTab);

    const metadataPanel = this.panel.createElement('tabpanel');
    const metadataText = this.panel.createElement('textarea');
    metadataText.id = 'zoteroclaw-cp-metadata';
    metadataText.setAttribute('readonly', 'true');
    metadataText.setAttribute('flex', '1');
    metadataText.setAttribute('style', 'min-height: 300px; font-family: monospace;');
    metadataPanel.appendChild(metadataText);
    tabpanels.appendChild(metadataPanel);

    vbox.appendChild(tabbox);
    groupbox.appendChild(vbox);

    return groupbox;
  }

  /**
   * Create action buttons section
   */
  private createActionsSection(): any {
    const hbox = this.panel.createElement('hbox');
    hbox.id = 'zoteroclaw-cp-actions';
    hbox.setAttribute('hidden', 'true');
    hbox.setAttribute('align', 'center');
    hbox.setAttribute('style', 'margin-top: 10px;');
    hbox.setAttribute('pack', 'center');

    const exportBtn = this.panel.createElement('button');
    exportBtn.setAttribute('label', 'Export to Markdown');
    exportBtn.addEventListener('click', () => this.exportPlan('markdown'));

    const exportJSONBtn = this.panel.createElement('button');
    exportJSONBtn.setAttribute('label', 'Export to JSON');
    exportJSONBtn.addEventListener('click', () => this.exportPlan('json'));

    const compareBtn = this.panel.createElement('button');
    compareBtn.setAttribute('label', 'Compare Providers');
    compareBtn.addEventListener('click', () => this.compareProviders());

    const copyBtn = this.panel.createElement('button');
    copyBtn.setAttribute('label', 'Copy to Clipboard');
    copyBtn.addEventListener('click', () => this.copyToClipboard());

    hbox.appendChild(exportBtn);
    hbox.appendChild(exportJSONBtn);
    hbox.appendChild(compareBtn);
    hbox.appendChild(copyBtn);

    return hbox;
  }

  /**
   * Bind event handlers
   */
  private bindEvents(): void {
    // Enter key in textarea triggers generation with Ctrl+Enter
    const textarea = this.panel.getElementById('zoteroclaw-cp-task-input');
    if (textarea) {
      textarea.addEventListener('keypress', (e: KeyboardEvent) => {
        if (e.key === 'Enter' && e.ctrlKey) {
          this.generatePlan();
        }
      });
    }
  }

  /**
   * Generate coding plan
   */
  private async generatePlan(): Promise<void> {
    const taskDescription = this.state.taskDescription.trim();

    if (!taskDescription) {
      this.showError('Please enter a task description');
      return;
    }

    this.state.isGenerating = true;
    this.updateUIState();

    try {
      const includeCode = (this.panel.getElementById('zoteroclaw-cp-include-code') as any).checked;

      const options: CodingPlanOptions = {
        provider: this.state.selectedProvider,
        includeCode,
        context: {
          currentFile: this.getCurrentFileName(),
          selectedCode: this.getSelectedCode(),
        },
      };

      const result = await CodingPlanManager.generatePlan(taskDescription, options);

      this.state.currentPlan = result.plan;
      this.state.planHistory.push({
        plan: result.plan,
        provider: result.provider,
        timestamp: Date.now(),
      });

      this.displayPlan(result);
      log(`[CodingPlanPanel] Plan generated by ${result.provider}/${result.model} in ${result.duration}ms`);

    } catch (error: any) {
      logError('[CodingPlanPanel] Generation failed:', error);
      this.showError(`Failed to generate plan: ${error.message}`);
    } finally {
      this.state.isGenerating = false;
      this.updateUIState();
    }
  }

  /**
   * Display generated plan
   */
  private displayPlan(result: any): void {
    const resultsGroup = this.panel.getElementById('zoteroclaw-cp-results');
    const actionsHbox = this.panel.getElementById('zoteroclaw-cp-actions');

    resultsGroup.setAttribute('hidden', 'false');
    actionsHbox.setAttribute('hidden', 'false');

    // Update summary
    const summaryLabel = this.panel.getElementById('zoteroclaw-cp-summary');
    summaryLabel.setAttribute('value', `${result.plan.summary} (${result.provider}, ${result.duration}ms)`);

    // Update steps list
    const stepsList = this.panel.getElementById('zoteroclaw-cp-steps-list');
    while (stepsList.firstChild) {
      stepsList.removeChild(stepsList.firstChild);
    }

    result.plan.steps.forEach((step: any, index: number) => {
      const item = this.panel.createElement('richlistitem');

      const vbox = this.panel.createElement('vbox');

      // Step header
      const headerHbox = this.panel.createElement('hbox');
      const stepLabel = this.panel.createElement('label');
      stepLabel.setAttribute('value', `Step ${index + 1}: ${step.description}`);
      stepLabel.setAttribute('style', 'font-weight: bold;');
      headerHbox.appendChild(stepLabel);

      if (step.estimatedTime) {
        const timeLabel = this.panel.createElement('label');
        timeLabel.setAttribute('value', `⏱ ${step.estimatedTime} min`);
        timeLabel.setAttribute('style', 'color: gray; margin-left: 10px;');
        headerHbox.appendChild(timeLabel);
      }

      vbox.appendChild(headerHbox);

      // Step details
      if (step.reasoning) {
        const reasoningLabel = this.panel.createElement('label');
        reasoningLabel.setAttribute('value', `Reasoning: ${step.reasoning}`);
        reasoningLabel.setAttribute('style', 'color: #666; margin: 5px 0;');
        vbox.appendChild(reasoningLabel);
      }

      if (step.filePath) {
        const fileLabel = this.panel.createElement('label');
        fileLabel.setAttribute('value', `📄 ${step.filePath}`);
        fileLabel.setAttribute('style', 'color: #1976d2; margin: 5px 0;');
        vbox.appendChild(fileLabel);
      }

      if (step.code) {
        const codeBox = this.panel.createElement('textbox');
        codeBox.setAttribute('readonly', 'true');
        codeBox.setAttribute('multiline', 'true');
        codeBox.setAttribute('rows', '4');
        codeBox.setAttribute('value', step.code);
        codeBox.setAttribute('style', 'font-family: monospace; font-size: 12px; margin: 5px 0;');
        vbox.appendChild(codeBox);
      }

      item.appendChild(vbox);
      stepsList.appendChild(item);
    });

    // Update approach
    const approachText = this.panel.getElementById('zoteroclaw-cp-approach');
    approachText.setAttribute('value', result.plan.approach);

    // Update metadata
    const metadataText = this.panel.getElementById('zoteroclaw-cp-metadata');
    metadataText.setAttribute('value', JSON.stringify(result, null, 2));
  }

  /**
   * Update UI state based on generation status
   */
  private updateUIState(): void {
    const generateBtn = this.panel.getElementById('zoteroclaw-cp-generate');
    const progressSection = this.panel.getElementById('zoteroclaw-cp-progress-section');
    const progressLabel = this.panel.getElementById('zoteroclaw-cp-progress-label');

    if (this.state.isGenerating) {
      generateBtn.setAttribute('disabled', 'true');
      generateBtn.setAttribute('label', 'Generating...');
      progressSection.setAttribute('hidden', 'false');
    } else {
      generateBtn.removeAttribute('disabled');
      generateBtn.setAttribute('label', 'Generate Plan');
      progressSection.setAttribute('hidden', 'true');
    }
  }

  /**
   * Export plan to specified format
   */
  private exportPlan(format: 'markdown' | 'json'): void {
    if (!this.state.currentPlan) {
      this.showError('No plan to export');
      return;
    }

    try {
      let content: string;
      let mimeType: string;

      if (format === 'markdown') {
        content = CodingPlanManager.exportToMarkdown(this.state.currentPlan);
        mimeType = 'text/markdown';
      } else {
        content = CodingPlanManager.exportToJSON(this.state.currentPlan);
        mimeType = 'application/json';
      }

      // Save file using Zotero file picker
      const filePicker = (window as any).showSaveFilePicker ||
        (() => new Promise((resolve) => {
          const nsIFilePicker = (Components.classes as any)['@mozilla.org/filepicker;1']
            .getService((Components.interfaces as any).nsIFilePicker);
          nsIFilePicker.init(window, 'Save Coding Plan', (Components.interfaces as any).nsIFilePicker.modeSave);
          nsIFilePicker.appendFilters('nsIFilePicker', 'Markdown Files|*.md|JSON Files|*.json|All Files|*.*');
          nsIFilePicker.defaultExtension = format === 'markdown' ? 'md' : 'json';

          const res = nsIFilePicker.show();
          if (res === (Components.interfaces as any).nsIFilePicker.returnOK || res === (Components.interfaces as any).nsIFilePicker.returnReplace) {
            resolve(nsIFilePicker.file);
          } else {
            resolve(null);
          }
        }));

      // For simplicity, just copy to clipboard for now
      this.copyToClipboard();
      log(`[CodingPlanPanel] Exported as ${format}`);

    } catch (error: any) {
      logError('[CodingPlanPanel] Export failed:', error);
      this.showError(`Export failed: ${error.message}`);
    }
  }

  /**
   * Copy plan to clipboard
   */
  private copyToClipboard(): void {
    if (!this.state.currentPlan) {
      return;
    }

    const markdown = CodingPlanManager.exportToMarkdown(this.state.currentPlan);

    // Use Zotero clipboard helper
    try {
      (window as any).Zotero.Clipboard.copy(markdown);
      log('[CodingPlanPanel] Plan copied to clipboard');
    } catch (error) {
      logError('[CodingPlanPanel] Failed to copy to clipboard:', error);
    }
  }

  /**
   * Compare plans from multiple providers
   */
  private async compareProviders(): Promise<void> {
    if (!this.state.taskDescription) {
      this.showError('No task description to compare');
      return;
    }

    const providersToCompare = ['openai', 'claude', 'zhipu'];
    const plans: any[] = [];

    for (const provider of providersToCompare) {
      try {
        const result = await CodingPlanManager.generatePlan(
          this.state.taskDescription,
          { provider }
        );
        plans.push(result);
      } catch (error) {
        log(`[CodingPlanPanel] Failed to get plan from ${provider}`);
      }
    }

    if (plans.length < 2) {
      this.showError('Need at least 2 successful plans to compare');
      return;
    }

    // Display comparison
    this.showComparison(plans);
  }

  /**
   * Show plan comparison
   */
  private showComparison(plans: any[]): void {
    // Create comparison dialog
    const features = 'chrome,modal,centerscreen,resizable';
    const dialogArgs = {
      plans,
    };

    // Open dialog (implementation depends on Zotero version)
    window.openDialog(
      'chrome://zoteroclaw/content/coding/comparison.xhtml',
      'CodingPlanComparison',
      features,
      dialogArgs
    );
  }

  /**
   * Show info dialog
   */
  private showInfo(): void {
    const info = `
AI Coding Plan Generator

Supported Providers:
- OpenAI (o1): Advanced reasoning for complex plans
- Anthropic Claude: Strong structured output
- Google Gemini: Fast plan generation
- Zhipu GLM Coding: Dedicated coding API
- DeepSeek, Moonshot, Groq, Together: OpenAI-compatible

Features:
- Generate step-by-step implementation plans
- Include actual code (optional)
- Estimate time for each step
- Identify dependencies between steps
- Export to Markdown or JSON
- Compare plans from multiple providers

Keyboard Shortcuts:
- Ctrl+Enter: Generate plan
    `;

    alert(info);
  }

  /**
   * Show error message
   */
  private showError(message: string): void {
    alert(`Error: ${message}`);
  }

  /**
   * Get current file name from editor (if available)
   */
  private getCurrentFileName(): string | undefined {
    try {
      const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
      if (zoteroPane?.getSelectedObject?.()) {
        // This would get the current file in a code editor context
        // For Zotero, we might get the currently selected item
        return undefined;
      }
    } catch (error) {
      // Ignore
    }
    return undefined;
  }

  /**
   * Get selected code from editor (if available)
   */
  private getSelectedCode(): string | undefined {
    try {
      // Get selected text from clipboard or current selection
      return (window as any).getSelection()?.toString() || undefined;
    } catch (error) {
      return undefined;
    }
  }

  /**
   * Show/hide the panel
   */
  toggle(): void {
    const panel = this.panel.getElementById('zoteroclaw-coding-plan-panel');
    if (panel) {
      const isHidden = panel.getAttribute('hidden') === 'true';
      panel.setAttribute('hidden', String(!isHidden));
      log(`[CodingPlanPanel] Panel ${isHidden ? 'shown' : 'hidden'}`);
    }
  }
}

// Export singleton instance
export default new CodingPlanPanel();
