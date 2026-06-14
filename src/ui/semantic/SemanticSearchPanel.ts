/**
 * SemanticSearchPanel - UI for semantic search functionality
 *
 * Provides a user interface for semantic similarity search,
 * duplicate detection, and related item discovery.
 *
 * @module ui/semantic/SemanticSearchPanel
 */

import SemanticSearch from '../../core/search/SemanticSearch';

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
  } = {
    tabClicks: [],
    searchInput: null,
    searchBtnClick: null,
    clearBtnClick: null,
    thresholdChange: null,
    inputKeypress: null,
    resultsDblclick: null,
    scanBtnClick: null,
  };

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

    const searchBtn = this.panel?.querySelector('#leadero-search-section button[label="Search"]');
    if (searchBtn && this.boundHandlers.searchBtnClick) {
      searchBtn.removeEventListener('click', this.boundHandlers.searchBtnClick);
    }

    const clearBtn = this.panel?.querySelector('#leadero-search-section button[label="Clear"]');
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
    };
    this.panel = null;

  }

  private setupUI(): void {
    if (this.panel.getElementById('leadero-semantic-search-panel')) {
      return;
    }

    const panel = this.panel.createElement('vbox');
    panel.id = 'leadero-semantic-search-panel';
    panel.setAttribute('style', 'padding: 10px;');
    panel.setAttribute('hidden', 'true');

    const tabbox = this.panel.createElement('hbox');
    tabbox.setAttribute('style', 'margin-bottom: 10px;');

    const tabs = [
      { id: 'search', label: getString('semantic-tab-search') },
      { id: 'similar', label: getString('semantic-tab-similar') },
      { id: 'duplicates', label: getString('semantic-tab-duplicates') },
    ];

    tabs.forEach(tab => {
      const button = this.panel.createElement('button');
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

    const zoteroPane = this.panel.getElementById('zotero-pane');
    if (zoteroPane) {
      zoteroPane.appendChild(panel);
    }

  }

  private createSearchSection(): any {
    const vbox = this.panel.createElement('vbox');
    vbox.id = 'leadero-search-section';

    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('align', 'center');

    const input = this.panel.createElement('textbox');
    input.id = 'leadero-semantic-search-input';
    input.setAttribute('flex', '1');
    input.setAttribute('placeholder', getString('semantic-placeholder'));
    this.boundHandlers.searchInput = (e: Event) => {
      this.state.searchQuery = (e.target as HTMLInputElement).value;
    };
    input.addEventListener('input', this.boundHandlers.searchInput);

    const searchButton = this.panel.createElement('button');
    searchButton.setAttribute('label', getString('semantic-btn-search'));
    this.boundHandlers.searchBtnClick = () => this.performSearch();
    searchButton.addEventListener('click', this.boundHandlers.searchBtnClick);

    const clearButton = this.panel.createElement('button');
    clearButton.setAttribute('label', getString('semantic-btn-clear'));
    this.boundHandlers.clearBtnClick = () => this.clearResults();
    clearButton.addEventListener('click', this.boundHandlers.clearBtnClick);

    hbox.appendChild(input);
    hbox.appendChild(searchButton);
    hbox.appendChild(clearButton);
    vbox.appendChild(hbox);

    const optionsBox = this.panel.createElement('hbox');
    optionsBox.setAttribute('align', 'center');
    optionsBox.setAttribute('style', 'margin-top: 5px;');

    const thresholdLabel = this.panel.createElement('label');
    thresholdLabel.setAttribute('value', getString('semantic-threshold-label'));

    const thresholdSlider = this.panel.createElement('scale');
    thresholdSlider.id = 'leadero-similarity-threshold';
    thresholdSlider.setAttribute('min', '50');
    thresholdSlider.setAttribute('max', '95');
    thresholdSlider.setAttribute('value', '75');
    thresholdSlider.setAttribute('flex', '1');

    const thresholdValue = this.panel.createElement('label');
    thresholdValue.id = 'leadero-threshold-value';
    thresholdValue.setAttribute('value', '0.75');

    this.boundHandlers.thresholdChange = (e: Event) => {
      const value = Number((e.target as HTMLInputElement).value) / 100;
      const tv = this.panel.getElementById('leadero-threshold-value');
      if (tv) tv.setAttribute('value', value.toFixed(2));
    };
    thresholdSlider.addEventListener('input', this.boundHandlers.thresholdChange);

    const limitLabel = this.panel.createElement('label');
    limitLabel.setAttribute('value', getString('semantic-limit-label'));

    const limitInput = this.panel.createElement('textbox');
    limitInput.id = 'leadero-result-limit';
    limitInput.setAttribute('width', '60');
    limitInput.setAttribute('value', '10');

    optionsBox.appendChild(thresholdLabel);
    optionsBox.appendChild(thresholdSlider);
    optionsBox.appendChild(thresholdValue);
    optionsBox.appendChild(this.panel.createElement('spacer'));
    optionsBox.appendChild(limitLabel);
    optionsBox.appendChild(limitInput);
    vbox.appendChild(optionsBox);

    return vbox;
  }

  private createResultsSection(): any {
    const vbox = this.panel.createElement('vbox');
    vbox.id = 'leadero-results-section';
    vbox.setAttribute('flex', '1');

    const header = this.panel.createElement('label');
    header.id = 'leadero-results-header';
    header.setAttribute('value', getString('semantic-results-header-search'));
    header.setAttribute('style', 'font-weight: bold; margin-top: 10px;');
    vbox.appendChild(header);

    const list = this.panel.createElement('richlistbox');
    list.id = 'leadero-results-list';
    list.setAttribute('flex', '1');
    list.setAttribute('style', 'min-height: 200px;');

    const emptyItem = this.panel.createElement('richlistitem');
    emptyItem.setAttribute('disabled', 'true');
    const emptyLabel = this.panel.createElement('label');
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
        searchSection?.setAttribute('hidden', 'false');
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
      const results = await SemanticSearch.searchByQuery(query, {
        threshold,
        limit,
      });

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
      this.showError('No active Zotero pane');
      return;
    }

    const selectedItems = zoteroPane.getSelectedItems();
    if (!selectedItems || selectedItems.length === 0) {
      this.showError('Please select an item first');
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

    const scanItem = this.panel.createElement('richlistitem');
    const scanButton = this.panel.createElement('button');
    scanButton.setAttribute('label', getString('semantic-scan-btn'));
    this.boundHandlers.scanBtnClick = () => this.scanForDuplicates();
    scanButton.addEventListener('click', this.boundHandlers.scanBtnClick);
    scanItem.appendChild(scanButton);
    list.appendChild(scanItem);

    const infoItem = this.panel.createElement('richlistitem');
    infoItem.setAttribute('disabled', 'true');
    const infoLabel = this.panel.createElement('label');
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
      const emptyItem = this.panel.createElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createElement('label');
      emptyLabel.setAttribute('value', getString('semantic-no-results'));
      emptyLabel.setAttribute('style', 'color: var(--fill-secondary);');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    results.forEach(result => {
      const item = this.panel.createElement('richlistitem');
      item.setAttribute('data-item-id', String(result.itemID));

      const vbox = this.panel.createElement('vbox');
      vbox.setAttribute('flex', '1');

      const titleBox = this.panel.createElement('hbox');
      const titleLabel = this.panel.createElement('label');
      titleLabel.setAttribute('value', result.title || `Item ${result.itemID}`);
      titleLabel.setAttribute('style', 'font-weight: bold;');

      const similarityLabel = this.panel.createElement('label');
      const similarityPercent = (result.similarity * 100).toFixed(0);
      similarityLabel.setAttribute('value', `${similarityPercent}%`);
      similarityLabel.setAttribute('style', `color: ${this.getSimilarityColor(result.similarity)}; font-weight: bold;`);

      titleBox.appendChild(titleLabel);
      titleBox.appendChild(this.panel.createElement('spacer'));
      titleBox.appendChild(similarityLabel);
      vbox.appendChild(titleBox);

      // Type label (optional)
      if (result.type) {
        const typeLabel = this.panel.createElement('label');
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
      const emptyItem = this.panel.createElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createElement('label');
      emptyLabel.setAttribute('value', getString('semantic-no-duplicates'));
      emptyLabel.setAttribute('style', 'color: var(--accent-green); font-weight: bold;');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    results.forEach(group => {
      const item = this.panel.createElement('richlistitem');

      const vbox = this.panel.createElement('vbox');
      vbox.setAttribute('flex', '1');

      const mainItem = Zotero.Items.get(group.itemID);
      const mainTitle = mainItem ? mainItem.getDisplayName() : `Item ${group.itemID}`;

      const titleLabel = this.panel.createElement('label');
      titleLabel.setAttribute('value', getString('semantic-duplicate-item', { args: { title: mainTitle, count: group.duplicateIDs.length } }));
      titleLabel.setAttribute('style', 'font-weight: bold; color: var(--accent-red);');
      vbox.appendChild(titleLabel);

      const idsLabel = this.panel.createElement('label');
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

    const progressItem = this.panel.createElement('richlistitem');
    const progressLabel = this.panel.createElement('label');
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
    const button = this.panel.querySelector(`button[label="${getString('semantic-btn-search')}"]`);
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

    const errorItem = this.panel.createElement('richlistitem');
    const errorLabel = this.panel.createElement('label');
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
    if (!this.panel) return;
    const panel = this.panel.getElementById('leadero-semantic-search-panel');
    if (!panel) return;
    const isHidden = panel.getAttribute('hidden') === 'true';
    panel.setAttribute('hidden', String(!isHidden));
  }
}

export default new SemanticSearchPanel();
