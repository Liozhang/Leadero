/**
 * SemanticSearchPanel - UI for semantic search functionality
 *
 * Provides a user interface for semantic similarity search,
 * duplicate detection, and related item discovery.
 *
 * @module ui/semantic/SemanticSearchPanel
 */

import SemanticSearch from '../../core/search/SemanticSearch';
import PdfChunkIndexer from '../../core/search/PdfChunkIndexer';
import PdfChunkStore from '../../core/search/PdfChunkStore';
import EmbeddingsManager from '../../core/ai/EmbeddingsManager';

import { getPref } from '../../utils/prefs';
import { getString } from '../../utils/locale';

interface PanelState {
  searchQuery: string;
  searchResults: Array<{
    itemID: number;
    similarity: number;
    title?: string;
    type?: string;
  }>;
  isSearching: boolean;
  activeTab: 'search' | 'similar' | 'duplicates';
}

export class SemanticSearchPanel {
  private panel: any = null;
  /** Direct reference to the panel DOM element, set by setupUI. */
  private panelElement: any = null;
  /** Cached similarity gradient colors, resolved from Zotero CSS variables. */
  private similarityColors: string[] = [];
  private state: PanelState = {
    searchQuery: '',
    searchResults: [],
    isSearching: false,
    activeTab: 'search',
  };

  // Bound event handler references for cleanup
  private boundHandlers: {
    tabClicks: Array<{ el: any; fn: () => void }>;
    searchInput: ((e: Event) => void) | null;
    searchBtnClick: (() => void) | null;
    clearBtnClick: (() => void) | null;
    thresholdChange: ((e: Event) => void) | null;
    inputKeypress: ((e: KeyboardEvent) => void) | null;
    resultsDblclick: (() => void) | null;
    scanBtnClick: (() => void) | null;
    buildCancelClick: (() => void) | null;
  } = {
    tabClicks: [],
    searchInput: null,
    searchBtnClick: null,
    clearBtnClick: null,
    thresholdChange: null,
    inputKeypress: null,
    resultsDblclick: null,
    scanBtnClick: null,
    buildCancelClick: null,
  };

  /** Flag flipped by the Cancel button to stop an in-progress index build. */
  private buildCancelled = false;

  initialize(window: Window): void {
    this.panel = window.document;
    this.cacheSimilarityColors();
    this.setupUI();
    this.bindEvents();
  }

  destroy(): void {
    for (const { el, fn } of this.boundHandlers.tabClicks) {
      el?.removeEventListener?.('click', fn);
    }

    const input = this.panel?.getElementById('leadero-semantic-search-input');
    if (input && this.boundHandlers.searchInput) {
      input.removeEventListener('input', this.boundHandlers.searchInput);
    }

    const searchBtn = this.panel?.querySelector('#leadero-search-section button[data-action="semantic-search"]');
    if (searchBtn && this.boundHandlers.searchBtnClick) {
      searchBtn.removeEventListener('click', this.boundHandlers.searchBtnClick);
    }

    const clearBtn = this.panel?.querySelector('#leadero-search-section button[data-action="semantic-clear"]');
    if (clearBtn && this.boundHandlers.clearBtnClick) {
      clearBtn.removeEventListener('click', this.boundHandlers.clearBtnClick);
    }

    // Remove threshold slider listener
    const slider = this.panel?.getElementById('leadero-similarity-threshold');
    if (slider && this.boundHandlers.thresholdChange) {
      slider.removeEventListener('input', this.boundHandlers.thresholdChange);
    }

    // Remove input keypress listener
    if (input && this.boundHandlers.inputKeypress) {
      input.removeEventListener('keypress', this.boundHandlers.inputKeypress);
    }

    // Remove results list dblclick listener
    const list = this.panel?.getElementById('leadero-results-list');
    if (list && this.boundHandlers.resultsDblclick) {
      list.removeEventListener('dblclick', this.boundHandlers.resultsDblclick);
    }

    const scanBtn = this.panel?.querySelector('#leadero-results-list button');
    if (scanBtn && this.boundHandlers.scanBtnClick) {
      scanBtn.removeEventListener('click', this.boundHandlers.scanBtnClick);
    }

    this.boundHandlers = {
      tabClicks: [],
      searchInput: null,
      searchBtnClick: null,
      clearBtnClick: null,
      thresholdChange: null,
      inputKeypress: null,
      resultsDblclick: null,
      scanBtnClick: null,
      buildCancelClick: null,
    };
    this.panel = null;
    this.panelElement = null;

  }

  private setupUI(): void {
    if (this.panelElement) {
      return;
    }

    const panel = this.panel.createXULElement('vbox');
    panel.id = 'leadero-semantic-search-panel';
    panel.setAttribute('style', 'padding: 10px;');
    panel.setAttribute('hidden', 'true');
    this.panelElement = panel;

    const tabbox = this.panel.createXULElement('hbox');
    tabbox.setAttribute('style', 'margin-bottom: 10px;');

    const tabs = [
      { id: 'search', label: getString('semantic-tab-search') },
      { id: 'similar', label: getString('semantic-tab-similar') },
      { id: 'duplicates', label: getString('semantic-tab-duplicates') },
    ];

    tabs.forEach(tab => {
      const button = this.panel.createXULElement('button');
      button.setAttribute('label', tab.label);
      button.setAttribute('data-tab', tab.id);
      const fn = () => this.switchTab(tab.id as 'search' | 'similar' | 'duplicates');
      button.addEventListener('click', fn);
      this.boundHandlers.tabClicks.push({ el: button, fn });
      tabbox.appendChild(button);
    });

    panel.appendChild(tabbox);

    const searchSection = this.createSearchSection();
    panel.appendChild(searchSection);

    const resultsSection = this.createResultsSection();
    panel.appendChild(resultsSection);

    const container = this.panel.getElementById('leadero-semantic-root')
      || this.panel.getElementById('zotero-item-pane');
    if (container) {
      container.appendChild(panel);
    } else {
      this.panel.documentElement.appendChild(panel);
    }

  }

  private createSearchSection(): any {
    const vbox = this.panel.createXULElement('vbox');
    vbox.id = 'leadero-search-section';

    const hbox = this.panel.createXULElement('hbox');
    hbox.setAttribute('align', 'center');

    const input = this.panel.createXULElement('textbox');
    input.id = 'leadero-semantic-search-input';
    input.setAttribute('flex', '1');
    input.setAttribute('placeholder', getString('semantic-placeholder'));
    this.boundHandlers.searchInput = (e: Event) => {
      this.state.searchQuery = (e.target as HTMLInputElement).value;
    };
    input.addEventListener('input', this.boundHandlers.searchInput);

    const searchButton = this.panel.createXULElement('button');
    searchButton.setAttribute('data-action', 'semantic-search');
    searchButton.setAttribute('label', getString('semantic-btn-search'));
    this.boundHandlers.searchBtnClick = () => this.performSearch();
    searchButton.addEventListener('click', this.boundHandlers.searchBtnClick);

    const clearButton = this.panel.createXULElement('button');
    clearButton.setAttribute('data-action', 'semantic-clear');
    clearButton.setAttribute('label', getString('semantic-btn-clear'));
    this.boundHandlers.clearBtnClick = () => this.clearResults();
    clearButton.addEventListener('click', this.boundHandlers.clearBtnClick);

    hbox.appendChild(input);
    hbox.appendChild(searchButton);
    hbox.appendChild(clearButton);
    vbox.appendChild(hbox);

    const optionsBox = this.panel.createXULElement('hbox');
    optionsBox.setAttribute('align', 'center');
    optionsBox.setAttribute('style', 'margin-top: 5px;');

    const thresholdLabel = this.panel.createXULElement('label');
    thresholdLabel.setAttribute('value', getString('semantic-threshold-label'));

    const thresholdSlider = this.panel.createXULElement('scale');
    thresholdSlider.id = 'leadero-similarity-threshold';
    thresholdSlider.setAttribute('min', '50');
    thresholdSlider.setAttribute('max', '95');
    thresholdSlider.setAttribute('value', '75');
    thresholdSlider.setAttribute('flex', '1');

    const thresholdValue = this.panel.createXULElement('label');
    thresholdValue.id = 'leadero-threshold-value';
    thresholdValue.setAttribute('value', '0.75');

    this.boundHandlers.thresholdChange = (e: Event) => {
      const value = Number((e.target as HTMLInputElement).value) / 100;
      const tv = this.panel.getElementById('leadero-threshold-value');
      if (tv) tv.setAttribute('value', value.toFixed(2));
    };
    thresholdSlider.addEventListener('input', this.boundHandlers.thresholdChange);

    const limitLabel = this.panel.createXULElement('label');
    limitLabel.setAttribute('value', getString('semantic-limit-label'));

    const limitInput = this.panel.createXULElement('textbox');
    limitInput.id = 'leadero-result-limit';
    limitInput.setAttribute('width', '60');
    limitInput.setAttribute('value', '10');

    optionsBox.appendChild(thresholdLabel);
    optionsBox.appendChild(thresholdSlider);
    optionsBox.appendChild(thresholdValue);
    optionsBox.appendChild(this.panel.createXULElement('spacer'));
    optionsBox.appendChild(limitLabel);
    optionsBox.appendChild(limitInput);
    vbox.appendChild(optionsBox);

    // Scope toggle: fulltext checkbox (unchecked = metadata-only search)
    const scopeBox = this.panel.createXULElement('hbox');
    scopeBox.setAttribute('align', 'center');
    scopeBox.setAttribute('style', 'margin-top: 5px;');
    const scopeCheck = this.panel.createXULElement('checkbox');
    scopeCheck.id = 'leadero-scope-fulltext';
    scopeCheck.setAttribute('label', getString('semantic-scope-fulltext'));
    scopeBox.appendChild(scopeCheck);
    vbox.appendChild(scopeBox);

    // Build full-text index row: button + progress label + cancel
    const buildBox = this.panel.createXULElement('hbox');
    buildBox.setAttribute('align', 'center');
    buildBox.setAttribute('style', 'margin-top: 5px;');
    const buildBtn = this.panel.createXULElement('button');
    buildBtn.id = 'leadero-build-index-btn';
    buildBtn.setAttribute('label', getString('semantic-build-index'));
    buildBtn.addEventListener('command', () => {
      this.buildFullTextIndex();
    });
    const progressLabel = this.panel.createXULElement('label');
    progressLabel.id = 'leadero-build-progress';
    progressLabel.setAttribute('hidden', 'true');
    const cancelBtn = this.panel.createXULElement('button');
    cancelBtn.id = 'leadero-build-cancel-btn';
    cancelBtn.setAttribute('label', getString('semantic-build-cancel'));
    cancelBtn.setAttribute('hidden', 'true');
    this.boundHandlers.buildCancelClick = () => {
      this.buildCancelled = true;
    };
    cancelBtn.addEventListener('command', this.boundHandlers.buildCancelClick);
    buildBox.appendChild(buildBtn);
    buildBox.appendChild(progressLabel);
    buildBox.appendChild(cancelBtn);
    vbox.appendChild(buildBox);

    // Model-changed warning (shown only when stale chunks detected)
    const warnBox = this.panel.createXULElement('hbox');
    warnBox.setAttribute('align', 'center');
    warnBox.setAttribute('style', 'margin-top: 5px;');
    const warnLabel = this.panel.createXULElement('label');
    warnLabel.id = 'leadero-model-warning';
    warnLabel.setAttribute('hidden', 'true');
    warnLabel.setAttribute(
      'style',
      'color: var(--fill-warning); flex: 1;',
    );
    const rebuildBtn = this.panel.createXULElement('button');
    rebuildBtn.id = 'leadero-rebuild-btn';
    rebuildBtn.setAttribute('label', getString('semantic-rebuild'));
    rebuildBtn.setAttribute('hidden', 'true');
    rebuildBtn.addEventListener('command', () => {
      this.rebuildForModelChange();
    });
    warnBox.appendChild(warnLabel);
    warnBox.appendChild(rebuildBtn);
    vbox.appendChild(warnBox);

    return vbox;
  }

  private createResultsSection(): any {
    const vbox = this.panel.createXULElement('vbox');
    vbox.id = 'leadero-results-section';
    vbox.setAttribute('flex', '1');

    const header = this.panel.createXULElement('label');
    header.id = 'leadero-results-header';
    header.setAttribute('value', getString('semantic-results-header-search'));
    header.setAttribute('style', 'font-weight: bold; margin-top: 10px;');
    vbox.appendChild(header);

    const list = this.panel.createXULElement('richlistbox');
    list.id = 'leadero-results-list';
    list.setAttribute('flex', '1');
    list.setAttribute('style', 'min-height: 200px;');

    const emptyItem = this.panel.createXULElement('richlistitem');
    emptyItem.setAttribute('disabled', 'true');
    const emptyLabel = this.panel.createXULElement('label');
    emptyLabel.setAttribute('value', getString('semantic-empty-hint'));
    emptyLabel.setAttribute('style', 'color: var(--fill-secondary); text-align: center;');
    emptyItem.appendChild(emptyLabel);
    list.appendChild(emptyItem);

    vbox.appendChild(list);

    return vbox;
  }

  private bindEvents(): void {
    const input = this.panel.getElementById('leadero-semantic-search-input');
    if (input) {
      this.boundHandlers.inputKeypress = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          this.performSearch();
        }
      };
      input.addEventListener('keypress', this.boundHandlers.inputKeypress);
    }

    // Double-click on result to open item
    const list = this.panel.getElementById('leadero-results-list');
    if (list) {
      this.boundHandlers.resultsDblclick = () => {
        const selectedItem = (list as any).selectedItem;
        if (selectedItem) {
          const itemID = selectedItem.getAttribute('data-item-id');
          if (itemID) {
            this.openItem(parseInt(itemID));
          }
        }
      };
      list.addEventListener('dblclick', this.boundHandlers.resultsDblclick);
    }
  }

  private switchTab(tabId: 'search' | 'similar' | 'duplicates'): void {
    this.state.activeTab = tabId;

    const buttons = this.panel.querySelectorAll('[data-tab]');
    buttons.forEach((btn: Element) => {
      const btnTab = btn.getAttribute('data-tab');
      if (btnTab === tabId) {
        (btn as HTMLElement).setAttribute('style', 'font-weight: bold;');
      } else {
        (btn as HTMLElement).removeAttribute('style');
      }
    });

    const searchSection = this.panel.getElementById('leadero-search-section');
    const resultsHeader = this.panel.getElementById('leadero-results-header');

    switch (tabId) {
      case 'search':
        searchSection?.removeAttribute('hidden');
        resultsHeader?.setAttribute('value', getString('semantic-results-header-search'));
        break;
      case 'similar':
        searchSection?.setAttribute('hidden', 'true');
        resultsHeader?.setAttribute('value', getString('semantic-results-header-similar'));
        this.findSimilarToSelected();
        break;
      case 'duplicates':
        searchSection?.setAttribute('hidden', 'true');
        resultsHeader?.setAttribute('value', getString('semantic-results-header-duplicates'));
        this.showDuplicateScanner();
        break;
    }

  }

  private async performSearch(): Promise<void> {
    const query = this.state.searchQuery.trim();
    if (!query) {
      return;
    }

    const thresholdSlider = this.panel.getElementById('leadero-similarity-threshold') as HTMLInputElement;
    const limitInput = this.panel.getElementById('leadero-result-limit') as HTMLInputElement;

    const threshold = thresholdSlider ? Number(thresholdSlider.value) / 100 : 0.75;
    const limit = limitInput ? parseInt(limitInput.value) || 10 : 10;

    this.state.isSearching = true;
    this.updateSearchButton(true);

    try {
      // Scope: fulltext checkbox selects between metadata (title+abstract)
      // and full PDF-body chunk search.
      const scopeEl = this.panel.getElementById('leadero-scope-fulltext');
      const useFullText = scopeEl?.getAttribute('checked') === 'true';

      const results = useFullText
        ? await SemanticSearch.searchFullText(query, { threshold, limit })
        : await SemanticSearch.searchByQuery(query, { threshold, limit });

      this.state.searchResults = results;
      this.displayResults(results);

    } catch (error: any) {
      this.showError(getString('semantic-search-failed', { args: { error: error.message } }));
    } finally {
      this.state.isSearching = false;
      this.updateSearchButton(false);
    }
  }

  private async findSimilarToSelected(): Promise<void> {
    const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
    if (!zoteroPane) {
      this.showError(getString('semantic-no-active-pane'));
      return;
    }

    const selectedItems = zoteroPane.getSelectedItems();
    if (!selectedItems || selectedItems.length === 0) {
      this.showError(getString('semantic-no-item-selected'));
      return;
    }

    const itemID = selectedItems[0].id;

    try {
      const results = await SemanticSearch.findSimilarItems(itemID, {
        threshold: 0.80,
        limit: 10,
      });

      this.displayResults(results);
    } catch (error: any) {
      this.showError(getString('semantic-search-failed', { args: { error: error.message } }));
    }
  }

  private showDuplicateScanner(): void {
    const list = this.panel.getElementById('leadero-results-list');
    if (!list) return;

    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const scanItem = this.panel.createXULElement('richlistitem');
    const scanButton = this.panel.createXULElement('button');
    scanButton.setAttribute('label', getString('semantic-scan-btn'));
    this.boundHandlers.scanBtnClick = () => this.scanForDuplicates();
    scanButton.addEventListener('click', this.boundHandlers.scanBtnClick);
    scanItem.appendChild(scanButton);
    list.appendChild(scanItem);

    const infoItem = this.panel.createXULElement('richlistitem');
    infoItem.setAttribute('disabled', 'true');
    const infoLabel = this.panel.createXULElement('label');
    infoLabel.setAttribute('value', getString('semantic-scan-desc'));
    infoLabel.setAttribute('style', 'color: var(--fill-secondary);');
    infoItem.appendChild(infoLabel);
    list.appendChild(infoItem);
  }

  private async scanForDuplicates(): Promise<void> {
    const threshold = 0.90;

    try {
      const results = await SemanticSearch.scanLibraryForDuplicates(
        threshold,
        (current, total) => this.showProgress(current, total),
      );

      this.displayDuplicateResults(results);
    } catch (error: any) {
      this.showError(getString('semantic-scan-failed', { args: { error: error.message } }));
    }
  }

  private displayResults(results: Array<{
    itemID: number;
    similarity: number;
    title?: string;
    type?: string;
  }>): void {
    const list = this.panel.getElementById('leadero-results-list');
    if (!list) return;

    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const header = this.panel.getElementById('leadero-results-header');
    if (header) {
      header.setAttribute('value', getString('semantic-results-count', { args: { count: results.length } }));
    }

    if (results.length === 0) {
      const emptyItem = this.panel.createXULElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createXULElement('label');
      emptyLabel.setAttribute('value', getString('semantic-no-results'));
      emptyLabel.setAttribute('style', 'color: var(--fill-secondary);');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    results.forEach(result => {
      const item = this.panel.createXULElement('richlistitem');
      item.setAttribute('data-item-id', String(result.itemID));

      const vbox = this.panel.createXULElement('vbox');
      vbox.setAttribute('flex', '1');

      const titleBox = this.panel.createXULElement('hbox');
      const titleLabel = this.panel.createXULElement('label');
      titleLabel.setAttribute('value', result.title || `Item ${result.itemID}`);
      titleLabel.setAttribute('style', 'font-weight: bold;');

      const similarityLabel = this.panel.createXULElement('label');
      const similarityPercent = (result.similarity * 100).toFixed(0);
      similarityLabel.setAttribute('value', `${similarityPercent}%`);
      similarityLabel.setAttribute('style', `color: ${this.getSimilarityColor(result.similarity)}; font-weight: bold;`);

      titleBox.appendChild(titleLabel);
      titleBox.appendChild(this.panel.createXULElement('spacer'));
      titleBox.appendChild(similarityLabel);
      vbox.appendChild(titleBox);

      // Type label (optional)
      if (result.type) {
        const typeLabel = this.panel.createXULElement('label');
        typeLabel.setAttribute('value', result.type);
        typeLabel.setAttribute('style', 'color: var(--fill-secondary); font-size: smaller;');
        vbox.appendChild(typeLabel);
      }

      item.appendChild(vbox);
      list.appendChild(item);
    });
  }

  private displayDuplicateResults(results: Array<{
    itemID: number;
    duplicateIDs: number[];
  }>): void {
    const list = this.panel.getElementById('leadero-results-list');
    if (!list) return;

    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const header = this.panel.getElementById('leadero-results-header');
    if (header) {
      header.setAttribute('value', getString('semantic-duplicate-groups', { args: { count: results.length } }));
    }

    if (results.length === 0) {
      const emptyItem = this.panel.createXULElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createXULElement('label');
      emptyLabel.setAttribute('value', getString('semantic-no-duplicates'));
      emptyLabel.setAttribute('style', 'color: var(--accent-green); font-weight: bold;');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    results.forEach(group => {
      const item = this.panel.createXULElement('richlistitem');

      const vbox = this.panel.createXULElement('vbox');
      vbox.setAttribute('flex', '1');

      const mainItem = Zotero.Items.get(group.itemID);
      const mainTitle = mainItem ? mainItem.getDisplayName() : `Item ${group.itemID}`;

      const titleLabel = this.panel.createXULElement('label');
      titleLabel.setAttribute('value', getString('semantic-duplicate-item', { args: { title: mainTitle, count: group.duplicateIDs.length } }));
      titleLabel.setAttribute('style', 'font-weight: bold; color: var(--accent-red);');
      vbox.appendChild(titleLabel);

      const idsLabel = this.panel.createXULElement('label');
      idsLabel.setAttribute('value', `IDs: ${group.itemID}, ${group.duplicateIDs.join(', ')}`);
      idsLabel.setAttribute('style', 'color: var(--fill-secondary); font-size: smaller;');
      vbox.appendChild(idsLabel);

      item.appendChild(vbox);
      list.appendChild(item);
    });
  }

  private showProgress(current: number, total: number): void {
    const list = this.panel.getElementById('leadero-results-list');
    if (!list) return;

    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const progressItem = this.panel.createXULElement('richlistitem');
    const progressLabel = this.panel.createXULElement('label');
    progressLabel.setAttribute('value', getString('semantic-scanning', { args: { current, total, percent: ((current / total) * 100).toFixed(0) } }));
    progressLabel.setAttribute('style', 'font-weight: bold; color: var(--accent-blue);');
    progressItem.appendChild(progressLabel);
    list.appendChild(progressItem);
  }

  private getSimilarityColor(similarity: number): string {
    if (similarity >= 0.9) return this.similarityColors[0]; // --accent-green
    if (similarity >= 0.8) return this.similarityColors[1]; // --accent-teal
    if (similarity >= 0.7) return this.similarityColors[2]; // --accent-yellow
    if (similarity >= 0.6) return this.similarityColors[3]; // --accent-orange
    return this.similarityColors[4]; // --accent-red
  }

  /** Read Zotero accent colors once and cache as fallback for similarity gradient. */
  private cacheSimilarityColors(): void {
    const fallbacks = ['#39bf68', '#59adc4', '#faa700', '#ff794c', '#db2c3a'];
    const vars = ['--accent-green', '--accent-teal', '--accent-yellow', '--accent-orange', '--accent-red'];
    try {
      const cs = this.panel.defaultView?.getComputedStyle(this.panel.documentElement);
      if (cs) {
        this.similarityColors = vars.map((v, i) => cs.getPropertyValue(v).trim() || fallbacks[i]);
      }
    } catch { /* not ready */ }
    if (this.similarityColors.length === 0) {
      this.similarityColors = fallbacks;
    }
  }

  private updateSearchButton(isSearching: boolean): void {
    const button = this.panel.querySelector('button[data-action="semantic-search"]');
    if (button) {
      if (isSearching) {
        button.setAttribute('label', getString('semantic-searching'));
        button.setAttribute('disabled', 'true');
      } else {
        button.setAttribute('label', getString('semantic-btn-search'));
        button.removeAttribute('disabled');
      }
    }
  }

  private clearResults(): void {
    this.state.searchResults = [];
    this.state.searchQuery = '';

    const input = this.panel.getElementById('leadero-semantic-search-input') as HTMLInputElement;
    if (input) input.value = '';

    const list = this.panel.getElementById('leadero-results-list');
    if (list) {
      while (list.firstChild) {
        list.removeChild(list.firstChild);
      }
    }

  }

  private showError(message: string): void {
    const list = this.panel.getElementById('leadero-results-list');
    if (!list) return;

    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const errorItem = this.panel.createXULElement('richlistitem');
    const errorLabel = this.panel.createXULElement('label');
    errorLabel.setAttribute('value', `Error: ${message}`);
    errorLabel.setAttribute('style', 'color: var(--accent-red);');
    errorItem.appendChild(errorLabel);
    list.appendChild(errorItem);
  }

  private openItem(itemID: number): void {
    const item = Zotero.Items.get(itemID);
    if (!item) return;

    const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
    if (zoteroPane) {
      zoteroPane.selectItems([itemID]);
    }
  }

  toggle(): void {
    if (!this.panelElement) return;
    const isHidden = this.panelElement.getAttribute('hidden') === 'true';
    if (isHidden) {
      this.panelElement.removeAttribute('hidden');
    } else {
      this.panelElement.setAttribute('hidden', 'true');
    }
    // When opening, refresh the model-changed warning (PdfChunkStore is
    // guaranteed initialized by now since startup already ran).
    if (isHidden) {
      this.checkModelWarning().catch(() => {});
    }
  }

  /**
   * Build the full-text index over every PDF in the library. Confirms
   * first, shows progress, supports cancel, alerts the final tally.
   */
  private async buildFullTextIndex(): Promise<void> {
    const buildBtn = this.panel.getElementById('leadero-build-index-btn');
    const progressLabel = this.panel.getElementById('leadero-build-progress');
    const cancelBtn = this.panel.getElementById('leadero-build-cancel-btn');
    if (!buildBtn || !progressLabel || !cancelBtn) return;

    const confirmed = Services.prompt.confirm(
      null as any,
      getString('semantic-build-index'),
      getString('semantic-build-confirm'),
    );
    if (!confirmed) return;

    this.buildCancelled = false;
    buildBtn.setAttribute('disabled', 'true');
    progressLabel.removeAttribute('hidden');
    cancelBtn.removeAttribute('hidden');
    progressLabel.setAttribute('value', getString('semantic-building', { args: { current: 0, total: 0 } }));

    try {
      const result = await PdfChunkIndexer.buildFullLibraryIndex(
        (p) => {
          progressLabel.setAttribute(
            'value',
            getString('semantic-building', { args: { current: p.current, total: p.total } }),
          );
        },
        () => this.buildCancelled,
      );

      // Build a readable summary. When items errored out, surface the first
      // few failed item IDs so the user can retry them individually — the
      // generic "X failed" count alone is not actionable.
      const failedDetails = result.skippedDetails.filter((d) =>
        d.reason.startsWith('error:'),
      );
      const failedList =
        failedDetails.length > 0
          ? failedDetails
              .slice(0, 5)
              .map((d) => `  • Item ${d.itemId}: ${d.reason.slice(0, 80)}`)
              .join('\n') +
            (failedDetails.length > 5
              ? `\n  • … and ${failedDetails.length - 5} more`
              : '')
          : '';

      Services.prompt.alert(
        null as any,
        getString('semantic-build-index'),
        getString('semantic-build-done', {
          args: {
            processed: result.processed,
            skipped: result.skipped,
            errors: result.errors,
          },
        }) + (failedList ? `\n\nFailed items:\n${failedList}` : ''),
      );
    } catch (e: any) {
      Zotero.debug(`[Leadero] SemanticSearchPanel build failed: ${e}`);
      Services.prompt.alert(
        null as any,
        getString('semantic-build-index'),
        getString('semantic-build-failed', {
          args: { error: String(e?.message || e).slice(0, 200) },
        }),
      );
    } finally {
      buildBtn.removeAttribute('disabled');
      progressLabel.setAttribute('hidden', 'true');
      cancelBtn.setAttribute('hidden', 'true');
    }
  }

  /**
   * Delete chunks belonging to any non-current model, then run a full
   * rebuild. Triggered by the "Rebuild" button next to the model-changed
   * warning.
   */
  private async rebuildForModelChange(): Promise<void> {
    const model = EmbeddingsManager.getModelInfo().name;
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT DISTINCT model FROM leadero_pdf_chunks WHERE model != ?`,
        [model],
      );
      for (const r of rows || []) {
        await PdfChunkStore.deleteChunksByModel(r.model);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] rebuildForModelChange cleanup failed: ${e}`);
    }
    const warn = this.panel?.getElementById('leadero-model-warning');
    const rebuildBtn = this.panel?.getElementById('leadero-rebuild-btn');
    if (warn) warn.setAttribute('hidden', 'true');
    if (rebuildBtn) rebuildBtn.setAttribute('hidden', 'true');
    await this.buildFullTextIndex();
  }

  /**
   * Show the model-changed warning if any chunks exist for a model other
   * than the currently-configured embedding model.
   */
  private async checkModelWarning(): Promise<void> {
    try {
      const model = EmbeddingsManager.getModelInfo().name;
      const stale = await PdfChunkStore.hasStaleChunks(model);
      const warn = this.panel?.getElementById('leadero-model-warning');
      const rebuildBtn = this.panel?.getElementById('leadero-rebuild-btn');
      if (stale && warn && rebuildBtn) {
        warn.setAttribute('value', getString('semantic-model-changed-warning'));
        warn.removeAttribute('hidden');
        rebuildBtn.removeAttribute('hidden');
      } else {
        if (warn) warn.setAttribute('hidden', 'true');
        if (rebuildBtn) rebuildBtn.setAttribute('hidden', 'true');
      }
    } catch (e) {
      Zotero.debug(`[Leadero] checkModelWarning failed: ${e}`);
    }
  }
}

export default new SemanticSearchPanel();
