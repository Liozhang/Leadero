/**
 * SemanticSearchPanel - UI for semantic search functionality
 *
 * Provides a user interface for semantic similarity search,
 * duplicate detection, and related item discovery.
 *
 * @module ui/semantic/SemanticSearchPanel
 */

import SemanticSearch from '../../core/search/SemanticSearch';
import { log, logError } from '../../utils/logger';
import { getPref } from '../../utils/prefs';

/**
 * Panel state
 */
interface PanelState {
  searchQuery: string;
  searchResults: Array<{
    itemID: number;
    similarity: number;
    title: string;
    type: string;
  }>;
  isSearching: boolean;
  activeTab: 'search' | 'similar' | 'duplicates';
}

/**
 * Semantic Search Panel
 * XUL-based UI panel for semantic search
 */
export class SemanticSearchPanel {
  private panel: any = null;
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

  /**
   * Initialize the panel
   */
  initialize(window: Window): void {
    this.panel = window.document;
    this.setupUI();
    this.bindEvents();
  }

  /**
   * Clean up all event listeners and references
   */
  destroy(): void {
    // Remove tab button listeners
    for (const { el, fn } of this.boundHandlers.tabClicks) {
      el?.removeEventListener?.('click', fn);
    }

    // Remove search input listener
    const input = this.panel?.getElementById('zoteroclaw-semantic-search-input');
    if (input && this.boundHandlers.searchInput) {
      input.removeEventListener('input', this.boundHandlers.searchInput);
    }

    // Remove search button listener
    const searchBtn = this.panel?.querySelector('#zoteroclaw-search-section button[label="Search"]');
    if (searchBtn && this.boundHandlers.searchBtnClick) {
      searchBtn.removeEventListener('click', this.boundHandlers.searchBtnClick);
    }

    // Remove clear button listener
    const clearBtn = this.panel?.querySelector('#zoteroclaw-search-section button[label="Clear"]');
    if (clearBtn && this.boundHandlers.clearBtnClick) {
      clearBtn.removeEventListener('click', this.boundHandlers.clearBtnClick);
    }

    // Remove threshold slider listener
    const slider = this.panel?.getElementById('zoteroclaw-similarity-threshold');
    if (slider && this.boundHandlers.thresholdChange) {
      slider.removeEventListener('input', this.boundHandlers.thresholdChange);
    }

    // Remove input keypress listener
    if (input && this.boundHandlers.inputKeypress) {
      input.removeEventListener('keypress', this.boundHandlers.inputKeypress);
    }

    // Remove results list dblclick listener
    const list = this.panel?.getElementById('zoteroclaw-results-list');
    if (list && this.boundHandlers.resultsDblclick) {
      list.removeEventListener('dblclick', this.boundHandlers.resultsDblclick);
    }

    // Remove scan button listener
    const scanBtn = this.panel?.querySelector('#zoteroclaw-results-list button');
    if (scanBtn && this.boundHandlers.scanBtnClick) {
      scanBtn.removeEventListener('click', this.boundHandlers.scanBtnClick);
    }

    // Clear all references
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

    log('[SemanticSearchPanel] Destroyed');
  }

  /**
   * Set up UI elements
   */
  private setupUI(): void {
    // Check if panel already exists
    if (this.panel.getElementById('zoteroclaw-semantic-search-panel')) {
      return;
    }

    // Create main panel container
    const panel = this.panel.createElement('vbox');
    panel.id = 'zoteroclaw-semantic-search-panel';
    panel.setAttribute('style', 'padding: 10px;');

    // Create tab buttons
    const tabbox = this.panel.createElement('hbox');
    tabbox.setAttribute('style', 'margin-bottom: 10px;');

    const tabs = [
      { id: 'search', label: 'Semantic Search' },
      { id: 'similar', label: 'Find Similar' },
      { id: 'duplicates', label: 'Duplicate Detection' },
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

    // Create search section
    const searchSection = this.createSearchSection();
    panel.appendChild(searchSection);

    // Create results section
    const resultsSection = this.createResultsSection();
    panel.appendChild(resultsSection);

    // Add to Zotero pane
    const zoteroPane = this.panel.getElementById('zotero-pane');
    if (zoteroPane) {
      zoteroPane.appendChild(panel);
    }

    log('[SemanticSearchPanel] Panel initialized');
  }

  /**
   * Create search input section
   */
  private createSearchSection(): any {
    const vbox = this.panel.createElement('vbox');
    vbox.id = 'zoteroclaw-search-section';

    // Search input
    const hbox = this.panel.createElement('hbox');
    hbox.setAttribute('align', 'center');

    const input = this.panel.createElement('textbox');
    input.id = 'zoteroclaw-semantic-search-input';
    input.setAttribute('flex', '1');
    input.setAttribute('placeholder', 'Enter search query...');
    this.boundHandlers.searchInput = (e: Event) => {
      this.state.searchQuery = (e.target as HTMLInputElement).value;
    };
    input.addEventListener('input', this.boundHandlers.searchInput);

    const searchButton = this.panel.createElement('button');
    searchButton.setAttribute('label', 'Search');
    this.boundHandlers.searchBtnClick = () => this.performSearch();
    searchButton.addEventListener('click', this.boundHandlers.searchBtnClick);

    const clearButton = this.panel.createElement('button');
    clearButton.setAttribute('label', 'Clear');
    this.boundHandlers.clearBtnClick = () => this.clearResults();
    clearButton.addEventListener('click', this.boundHandlers.clearBtnClick);

    hbox.appendChild(input);
    hbox.appendChild(searchButton);
    hbox.appendChild(clearButton);
    vbox.appendChild(hbox);

    // Options row
    const optionsBox = this.panel.createElement('hbox');
    optionsBox.setAttribute('align', 'center');
    optionsBox.setAttribute('style', 'margin-top: 5px;');

    // Threshold slider
    const thresholdLabel = this.panel.createElement('label');
    thresholdLabel.setAttribute('value', 'Similarity Threshold:');

    const thresholdSlider = this.panel.createElement('scale');
    thresholdSlider.id = 'zoteroclaw-similarity-threshold';
    thresholdSlider.setAttribute('min', '50');
    thresholdSlider.setAttribute('max', '95');
    thresholdSlider.setAttribute('value', '75');
    thresholdSlider.setAttribute('flex', '1');

    const thresholdValue = this.panel.createElement('label');
    thresholdValue.id = 'zoteroclaw-threshold-value';
    thresholdValue.setAttribute('value', '0.75');

    this.boundHandlers.thresholdChange = (e: Event) => {
      const value = Number((e.target as HTMLInputElement).value) / 100;
      const tv = this.panel.getElementById('zoteroclaw-threshold-value');
      if (tv) tv.setAttribute('value', value.toFixed(2));
    };
    thresholdSlider.addEventListener('input', this.boundHandlers.thresholdChange);

    // Limit input
    const limitLabel = this.panel.createElement('label');
    limitLabel.setAttribute('value', 'Results:');

    const limitInput = this.panel.createElement('textbox');
    limitInput.id = 'zoteroclaw-result-limit';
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

  /**
   * Create results display section
   */
  private createResultsSection(): any {
    const vbox = this.panel.createElement('vbox');
    vbox.id = 'zoteroclaw-results-section';
    vbox.setAttribute('flex', '1');

    // Results header
    const header = this.panel.createElement('label');
    header.id = 'zoteroclaw-results-header';
    header.setAttribute('value', 'Search Results');
    header.setAttribute('style', 'font-weight: bold; margin-top: 10px;');
    vbox.appendChild(header);

    // Results list
    const list = this.panel.createElement('richlistbox');
    list.id = 'zoteroclaw-results-list';
    list.setAttribute('flex', '1');
    list.setAttribute('style', 'min-height: 200px;');

    // Empty state
    const emptyItem = this.panel.createElement('richlistitem');
    emptyItem.setAttribute('disabled', 'true');
    const emptyLabel = this.panel.createElement('label');
    emptyLabel.setAttribute('value', 'Enter a query to search for semantically similar items');
    emptyLabel.setAttribute('style', 'color: gray; text-align: center;');
    emptyItem.appendChild(emptyLabel);
    list.appendChild(emptyItem);

    vbox.appendChild(list);

    return vbox;
  }

  /**
   * Bind event handlers
   */
  private bindEvents(): void {
    // Enter key in search input
    const input = this.panel.getElementById('zoteroclaw-semantic-search-input');
    if (input) {
      this.boundHandlers.inputKeypress = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          this.performSearch();
        }
      };
      input.addEventListener('keypress', this.boundHandlers.inputKeypress);
    }

    // Double-click on result to open item
    const list = this.panel.getElementById('zoteroclaw-results-list');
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

  /**
   * Switch between tabs
   */
  private switchTab(tabId: 'search' | 'similar' | 'duplicates'): void {
    this.state.activeTab = tabId;

    // Update tab button styles
    const buttons = this.panel.querySelectorAll('[data-tab]');
    buttons.forEach(btn => {
      const btnTab = btn.getAttribute('data-tab');
      if (btnTab === tabId) {
        (btn as HTMLElement).setAttribute('style', 'font-weight: bold;');
      } else {
        (btn as HTMLElement).removeAttribute('style');
      }
    });

    // Update UI based on active tab
    const searchSection = this.panel.getElementById('zoteroclaw-search-section');
    const resultsHeader = this.panel.getElementById('zoteroclaw-results-header');

    switch (tabId) {
      case 'search':
        searchSection?.setAttribute('hidden', 'false');
        resultsHeader?.setAttribute('value', 'Search Results');
        break;
      case 'similar':
        searchSection?.setAttribute('hidden', 'true');
        resultsHeader?.setAttribute('value', 'Similar Items');
        this.findSimilarToSelected();
        break;
      case 'duplicates':
        searchSection?.setAttribute('hidden', 'true');
        resultsHeader?.setAttribute('value', 'Duplicate Detection');
        this.showDuplicateScanner();
        break;
    }

    log(`[SemanticSearchPanel] Switched to tab: ${tabId}`);
  }

  /**
   * Perform semantic search
   */
  private async performSearch(): Promise<void> {
    const query = this.state.searchQuery.trim();
    if (!query) {
      return;
    }

    const thresholdSlider = this.panel.getElementById('zoteroclaw-similarity-threshold') as HTMLInputElement;
    const limitInput = this.panel.getElementById('zoteroclaw-result-limit') as HTMLInputElement;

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

      log(`[SemanticSearchPanel] Found ${results.length} results for: ${query}`);
    } catch (error: any) {
      logError('[SemanticSearchPanel] Search failed:', error);
      this.showError('Search failed: ' + error.message);
    } finally {
      this.state.isSearching = false;
      this.updateSearchButton(false);
    }
  }

  /**
   * Find items similar to selected items
   */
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
      log(`[SemanticSearchPanel] Found ${results.length} similar items`);
    } catch (error: any) {
      logError('[SemanticSearchPanel] Similar items search failed:', error);
      this.showError('Search failed: ' + error.message);
    }
  }

  /**
   * Show duplicate scanner
   */
  private showDuplicateScanner(): void {
    const list = this.panel.getElementById('zoteroclaw-results-list');
    if (!list) return;

    // Clear existing items
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    // Add scan button
    const scanItem = this.panel.createElement('richlistitem');
    const scanButton = this.panel.createElement('button');
    scanButton.setAttribute('label', 'Scan Library for Duplicates');
    this.boundHandlers.scanBtnClick = () => this.scanForDuplicates();
    scanButton.addEventListener('click', this.boundHandlers.scanBtnClick);
    scanItem.appendChild(scanButton);
    list.appendChild(scanItem);

    // Add info text
    const infoItem = this.panel.createElement('richlistitem');
    infoItem.setAttribute('disabled', 'true');
    const infoLabel = this.panel.createElement('label');
    infoLabel.setAttribute('value', 'Scanning will compare all items in your library for semantic similarity');
    infoLabel.setAttribute('style', 'color: gray;');
    infoItem.appendChild(infoLabel);
    list.appendChild(infoItem);
  }

  /**
   * Scan library for duplicates
   */
  private async scanForDuplicates(): Promise<void> {
    const threshold = 0.90;
    let processed = 0;
    const results: Array<{ itemID: number; duplicateIDs: number[] }> = [];

    try {
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      // Update progress
      this.showProgress(0, allItems.length);

      for (const item of allItems) {
        const result = await SemanticSearch.findDuplicates(item.id, threshold);
        if (result && result.duplicateIDs.length > 0) {
          results.push({
            itemID: result.itemID,
            duplicateIDs: result.duplicateIDs,
          });
        }

        processed++;
        this.showProgress(processed, allItems.length);
      }

      this.displayDuplicateResults(results);
      log(`[SemanticSearchPanel] Found ${results.length} potential duplicate groups`);
    } catch (error: any) {
      logError('[SemanticSearchPanel] Duplicate scan failed:', error);
      this.showError('Scan failed: ' + error.message);
    }
  }

  /**
   * Display search results
   */
  private displayResults(results: Array<{
    itemID: number;
    similarity: number;
    title?: string;
    type?: string;
  }>): void {
    const list = this.panel.getElementById('zoteroclaw-results-list');
    if (!list) return;

    // Clear existing items
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    // Update header
    const header = this.panel.getElementById('zoteroclaw-results-header');
    if (header) {
      header.setAttribute('value', `Results (${results.length})`);
    }

    if (results.length === 0) {
      const emptyItem = this.panel.createElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createElement('label');
      emptyLabel.setAttribute('value', 'No results found. Try lowering the similarity threshold.');
      emptyLabel.setAttribute('style', 'color: gray;');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    // Add result items
    results.forEach(result => {
      const item = this.panel.createElement('richlistitem');
      item.setAttribute('data-item-id', String(result.itemID));

      const vbox = this.panel.createElement('vbox');
      vbox.setAttribute('flex', '1');

      // Title with similarity badge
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
        typeLabel.setAttribute('style', 'color: gray; font-size: smaller;');
        vbox.appendChild(typeLabel);
      }

      item.appendChild(vbox);
      list.appendChild(item);
    });
  }

  /**
   * Display duplicate detection results
   */
  private displayDuplicateResults(results: Array<{
    itemID: number;
    duplicateIDs: number[];
  }>): void {
    const list = this.panel.getElementById('zoteroclaw-results-list');
    if (!list) return;

    // Clear existing items
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    // Update header
    const header = this.panel.getElementById('zoteroclaw-results-header');
    if (header) {
      header.setAttribute('value', `Duplicate Groups (${results.length})`);
    }

    if (results.length === 0) {
      const emptyItem = this.panel.createElement('richlistitem');
      emptyItem.setAttribute('disabled', 'true');
      const emptyLabel = this.panel.createElement('label');
      emptyLabel.setAttribute('value', 'No duplicates found!');
      emptyLabel.setAttribute('style', 'color: green; font-weight: bold;');
      emptyItem.appendChild(emptyLabel);
      list.appendChild(emptyItem);
      return;
    }

    // Add duplicate groups
    results.forEach(group => {
      const item = this.panel.createElement('richlistitem');

      const vbox = this.panel.createElement('vbox');
      vbox.setAttribute('flex', '1');

      const mainItem = Zotero.Items.get(group.itemID);
      const mainTitle = mainItem ? mainItem.getDisplayName() : `Item ${group.itemID}`;

      const titleLabel = this.panel.createElement('label');
      titleLabel.setAttribute('value', `${mainTitle} + ${group.duplicateIDs.length} duplicates`);
      titleLabel.setAttribute('style', 'font-weight: bold; color: #d32f2f;');
      vbox.appendChild(titleLabel);

      const idsLabel = this.panel.createElement('label');
      idsLabel.setAttribute('value', `IDs: ${group.itemID}, ${group.duplicateIDs.join(', ')}`);
      idsLabel.setAttribute('style', 'color: gray; font-size: smaller;');
      vbox.appendChild(idsLabel);

      item.appendChild(vbox);
      list.appendChild(item);
    });
  }

  /**
   * Show progress indicator
   */
  private showProgress(current: number, total: number): void {
    const list = this.panel.getElementById('zoteroclaw-results-list');
    if (!list) return;

    // Clear existing items
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    // Add progress item
    const progressItem = this.panel.createElement('richlistitem');
    const progressLabel = this.panel.createElement('label');
    progressLabel.setAttribute('value', `Scanning: ${current}/${total} (${((current / total) * 100).toFixed(0)}%)`);
    progressLabel.setAttribute('style', 'font-weight: bold; color: #1976d2;');
    progressItem.appendChild(progressLabel);
    list.appendChild(progressItem);
  }

  /**
   * Get color based on similarity score
   */
  private getSimilarityColor(similarity: number): string {
    if (similarity >= 0.9) return '#4caf50'; // Green
    if (similarity >= 0.8) return '#8bc34a'; // Light green
    if (similarity >= 0.7) return '#ffc107'; // Amber
    if (similarity >= 0.6) return '#ff9800'; // Orange
    return '#f44336'; // Red
  }

  /**
   * Update search button state
   */
  private updateSearchButton(isSearching: boolean): void {
    const button = this.panel.querySelector('button[label="Search"]');
    if (button) {
      if (isSearching) {
        button.setAttribute('label', 'Searching...');
        button.setAttribute('disabled', 'true');
      } else {
        button.setAttribute('label', 'Search');
        button.removeAttribute('disabled');
      }
    }
  }

  /**
   * Clear results
   */
  private clearResults(): void {
    this.state.searchResults = [];
    this.state.searchQuery = '';

    const input = this.panel.getElementById('zoteroclaw-semantic-search-input') as HTMLInputElement;
    if (input) input.value = '';

    const list = this.panel.getElementById('zoteroclaw-results-list');
    if (list) {
      while (list.firstChild) {
        list.removeChild(list.firstChild);
      }
    }

    log('[SemanticSearchPanel] Results cleared');
  }

  /**
   * Show error message
   */
  private showError(message: string): void {
    const list = this.panel.getElementById('zoteroclaw-results-list');
    if (!list) return;

    // Clear existing items
    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const errorItem = this.panel.createElement('richlistitem');
    const errorLabel = this.panel.createElement('label');
    errorLabel.setAttribute('value', `Error: ${message}`);
    errorLabel.setAttribute('style', 'color: red;');
    errorItem.appendChild(errorLabel);
    list.appendChild(errorItem);
  }

  /**
   * Open an item in Zotero
   */
  private openItem(itemID: number): void {
    const item = Zotero.Items.get(itemID);
    if (!item) return;

    const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
    if (zoteroPane) {
      zoteroPane.selectItems([itemID]);
      log(`[SemanticSearchPanel] Opened item: ${itemID}`);
    }
  }

  /**
   * Show/hide the panel
   */
  toggle(): void {
    const panel = this.panel.getElementById('zoteroclaw-semantic-search-panel');
    if (panel) {
      const isHidden = panel.getAttribute('hidden') === 'true';
      panel.setAttribute('hidden', String(!isHidden));
      log(`[SemanticSearchPanel] Panel ${isHidden ? 'shown' : 'hidden'}`);
    }
  }
}

// Export singleton instance
export default new SemanticSearchPanel();
