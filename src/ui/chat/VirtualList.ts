/**
 * VirtualList - Virtual Scrolling Component
 *
 * Efficiently renders large lists by only displaying visible items.
 * Uses windowing technique to maintain performance with thousands of items.
 *
 * @module ui/chat/VirtualList
 */

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Item data structure
 */
export interface VirtualItem<T = any> {
  /** Unique identifier */
  id: string;
  /** Item data */
  data: T;
  /** Estimated height (undefined = use default) */
  height?: number;
}

/**
 * Virtual list configuration
 */
export interface VirtualListConfig<T = any> {
  /** Container element */
  container: HTMLElement;
  /** Item height (fixed or average) */
  itemHeight: number | ((item: VirtualItem<T>, index: number) => number);
  /** Number of extra items to render above/below viewport */
  overscan?: number;
  /** Render callback */
  renderItem: (item: VirtualItem<T>, index: number) => HTMLElement;
  /** Callback when item height changes (for dynamic sizing) */
  onItemHeightChange?: (id: string, height: number) => void;
  /** Enable dynamic height measurement */
  dynamicHeight?: boolean;
  /** Callback when user scrolls into/out of "near bottom" zone */
  onNearBottomChange?: (isNear: boolean) => void;
}

/**
 * Viewport state
 */
interface ViewportState {
  /** Scroll offset in pixels */
  scrollTop: number;
  /** Visible height in pixels */
  viewportHeight: number;
  /** Index of first visible item */
  startIndex: number;
  /** Index of last visible item */
  endIndex: number;
}

// ============================================================================
// VirtualList Class
// ============================================================================

export class VirtualList<T = any> {
  private container: HTMLElement;
  private doc: Document;
  private spacerBefore: HTMLElement;
  private spacerAfter: HTMLElement;
  private viewport: HTMLElement;
  private itemMap: Map<string, HTMLElement> = new Map();
  // Track streaming elements separately from regular items
  private streamingItems: Map<string, HTMLElement> = new Map();

  // Data
  private items: VirtualItem<T>[] = [];
  private itemHeights: Map<string, number> = new Map();
  private itemCount = 0;

  // Config
  private itemHeight: number | ((item: VirtualItem<T>, index: number) => number);
  private defaultItemHeight: number;
  private overscan: number;
  private renderItem: (item: VirtualItem<T>, index: number) => HTMLElement;
  private onItemHeightChange?: (id: string, height: number) => void;
  private dynamicHeight: boolean;
  private onNearBottomChange?: (isNearBottom: boolean) => void;
  private _isNearBottom = true;

  // State
  private scrollTop = 0;
  private viewportHeight = 0;
  private totalHeight = 0;
  private isScrolling = false;
  private scrollTimeout: ReturnType<typeof setTimeout> | null = null;

  // Resize observer for dynamic heights
  private resizeObserver: ResizeObserver | null = null;

  constructor(config: VirtualListConfig<T>) {
    this.container = config.container;
    // Get the correct document context from the container
    this.doc = config.container.ownerDocument || (typeof document !== "undefined" ? document : null as any);
    if (!this.doc) {
      throw new Error("VirtualList: Cannot access document context");
    }

    this.itemHeight = config.itemHeight;
    this.defaultItemHeight = typeof config.itemHeight === "number" ? config.itemHeight : 50;
    this.overscan = config.overscan ?? 3;
    this.renderItem = config.renderItem;
    this.onItemHeightChange = config.onItemHeightChange;
    this.dynamicHeight = config.dynamicHeight ?? false;
    this.onNearBottomChange = config.onNearBottomChange;

    this.render();
    this.bindEvents();
    this.updateViewport();
  }

  // ========================================================================
  // Public Methods
  // ========================================================================

  /**
   * Set items and re-render
   */
  setItems(items: VirtualItem<T>[]): void {
    this.items = items;
    this.itemCount = items.length;
    this.itemHeights.clear();

    // Calculate total height
    this.calculateTotalHeight();

    // Clear and re-render
    this.clearRenderedItems();
    this.updateViewport();
  }

  /**
   * Append items to the list
   */
  appendItems(items: VirtualItem<T>[]): void {
    const startIndex = this.items.length;
    this.items.push(...items);
    this.itemCount = this.items.length;

    this.calculateTotalHeight();
    this.updateViewport();
  }

  /**
   * Add a streaming element that participates in virtual scrolling
   * The element is positioned at the bottom using absolute positioning
   */
  addStreamingElement(id: string, element: HTMLElement): void {
    this.streamingItems.set(id, element);

    // Position at the bottom using absolute positioning
    const offset = this.totalHeight;
    element.style.position = "absolute";
    element.style.top = `${offset}px`;
    element.style.width = "100%";
    element.style.left = "0";
    element.style.boxSizing = "border-box";
    // Ensure element is visible (not covered by spacerAfter)
    element.style.zIndex = "1";

    this.viewport.appendChild(element);

    // Update total height with initial estimate
    const estimatedHeight = 80;
    this.totalHeight += estimatedHeight;

    // Set initial height in itemHeights for tracking
    this.itemHeights.set(id, estimatedHeight);

    // Update spacer after to 0
    this.spacerAfter.style.height = "0px";
  }

  /**
   * Remove a streaming element (when finalizing or error)
   */
  removeStreamingElement(id: string): void {
    const element = this.streamingItems.get(id);
    if (element) {
      element.remove();
      this.streamingItems.delete(id);
      this.itemHeights.delete(id);
      // Recalculate total height and re-render
      this.calculateTotalHeight();
      this.updateViewport();
    }
  }

  /**
   * Get a streaming element by ID
   */
  getStreamingElement(id: string): HTMLElement | undefined {
    return this.streamingItems.get(id);
  }

  /**
   * Update streaming element content and re-measure height
   */
  updateStreamingElement(id: string, content: string, plainText = false): void {
    const element = this.streamingItems.get(id);
    if (!element) return;

    const contentDiv = element.querySelector(".streaming-content") as HTMLElement;
    if (!contentDiv) return;

    if (plainText) {
      // Streaming mode: use textContent (no sanitizer interference) + DOM br elements for line breaks
      // Clear existing content
      while (contentDiv.firstChild) {
        contentDiv.removeChild(contentDiv.firstChild);
      }
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (i > 0) {
          contentDiv.appendChild(this.doc.createElement("br"));
        }
        contentDiv.appendChild(this.doc.createTextNode(lines[i]));
      }
    } else {
      // Final rendering: Use DOMParser to parse HTML and import nodes
      const parser = new this.doc.defaultView!.DOMParser();
      const parsedDoc = parser.parseFromString(`<div>${content}</div>`, "text/html");
      const sourceDiv = parsedDoc.body.firstChild as HTMLElement;

      // Clear existing content
      while (contentDiv.firstChild) {
        contentDiv.removeChild(contentDiv.firstChild);
      }

      // Import and append new content
      if (sourceDiv) {
        const children = Array.from(sourceDiv.childNodes);
        for (const child of children) {
          const imported = this.doc.importNode(child, true);
          contentDiv.appendChild(imported);
        }
      }
    }

    // Re-measure and update height on next animation frame
    requestAnimationFrame(() => {
      const newHeight = element.offsetHeight || 80;
      const oldHeight = this.itemHeights.get(id) || 80;

      if (newHeight !== oldHeight) {
        this.itemHeights.set(id, newHeight);
        this.calculateTotalHeight();
        this.updateViewport();
      }
    });
  }

  /**
   * Prepend items to the list
   */
  prependItems(items: VirtualItem<T>[]): void {
    this.items.unshift(...items);
    this.itemCount = this.items.length;

    // Shift height map
    const newHeights = new Map<string, number>();
    for (const [id, height] of this.itemHeights) {
      newHeights.set(id, height);
    }
    this.itemHeights = newHeights;

    this.calculateTotalHeight();
    this.updateViewport();
  }

  /**
   * Update a specific item
   */
  updateItem(id: string, data: Partial<T>): void {
    const index = this.items.findIndex(item => item.id === id);
    if (index === -1) return;

    this.items[index] = { ...this.items[index], data };

    // Re-render if visible
    const state = this.getViewportState();
    if (index >= state.startIndex && index <= state.endIndex) {
      this.renderItemAtIndex(index);
    }
  }

  /**
   * Scroll to an item
   */
  scrollToItem(id: string, alignment: "start" | "center" | "end" | "auto" = "auto"): void {
    const index = this.items.findIndex(item => item.id === id);
    if (index === -1) return;

    let scrollTop = 0;

    // Calculate offset to item
    for (let i = 0; i < index; i++) {
      const item = this.items[i];
      const height = this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
      scrollTop += height;
    }

    const itemHeight = this.itemHeights.get(this.items[index].id) ?? this.getItemHeight(this.items[index], index);

    // Adjust based on alignment
    switch (alignment) {
      case "start":
        // Already at the item top
        break;
      case "center":
        scrollTop -= (this.viewportHeight - itemHeight) / 2;
        break;
      case "end":
        scrollTop -= this.viewportHeight - itemHeight;
        break;
      case "auto":
        if (scrollTop < this.scrollTop) {
          // Item is above viewport, scroll to top
          // Already at item top
        } else if (scrollTop + itemHeight > this.scrollTop + this.viewportHeight) {
          // Item is below viewport, scroll to bottom
          scrollTop -= this.viewportHeight - itemHeight;
        } else {
          // Item is already visible, don't scroll
          return;
        }
        break;
    }

    // Clamp to valid range
    scrollTop = Math.max(0, Math.min(scrollTop, this.totalHeight - this.viewportHeight));

    this.viewport.scrollTop = scrollTop;
  }

  /**
   * Scroll to bottom
   */
  scrollToBottom(): void {
    this.viewport.scrollTop = this.totalHeight;
  }

  /**
   * Check if user is near the bottom of the list (within threshold pixels)
   */
  isNearBottom(threshold: number = 100): boolean {
    return this.totalHeight - this.scrollTop - this.viewportHeight <= threshold;
  }

  /**
   * Scroll to bottom only if user is already near the bottom.
   * Returns true if scroll was performed.
   */
  scrollToBottomIfNeeded(threshold: number = 100): boolean {
    if (this.isNearBottom(threshold)) {
      this.scrollToBottom();
      return true;
    }
    return false;
  }

  /**
   * Get current scroll position
   */
  getScrollTop(): number {
    return this.scrollTop;
  }

  /**
   * Refresh the view (re-calculate heights and re-render)
   */
  refresh(): void {
    if (this.dynamicHeight) {
      this.measureItemHeights();
    }
    this.calculateTotalHeight();
    this.updateViewport();
  }

  /**
   * Destroy the virtual list
   */
  destroy(): void {
    this.unbindEvents();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    // Clear streaming elements
    for (const element of this.streamingItems.values()) {
      element.remove();
    }
    this.streamingItems.clear();

    this.clearRenderedItems();
    this.viewport.remove();
  }

  // ========================================================================
  // Private Methods
  // ========================================================================

  /**
   * Render the initial structure
   */
  private render(): void {
    // Create viewport
    this.viewport = this.doc.createElement("div");
    this.viewport.className = "virtual-list-viewport";
    this.viewport.style.cssText = `
      flex: 1;
      min-height: 0;
      overflow: auto;
      position: relative;
    `;

    // Create spacers
    this.spacerBefore = this.doc.createElement("div");
    this.spacerBefore.className = "virtual-list-spacer-before";
    this.spacerBefore.style.cssText = `
      height: 0px;
      pointer-events: none;
    `;

    this.spacerAfter = this.doc.createElement("div");
    this.spacerAfter.className = "virtual-list-spacer-after";
    this.spacerAfter.style.cssText = `
      height: 0px;
      pointer-events: none;
    `;

    // Assemble
    this.viewport.appendChild(this.spacerBefore);
    this.viewport.appendChild(this.spacerAfter);

    // Clear container and append viewport (XUL-safe: remove children individually)
    while (this.container.firstChild) {
      this.container.removeChild(this.container.firstChild);
    }
    this.container.appendChild(this.viewport);
  }

  /**
   * Bind event listeners
   */
  private bindEvents(): void {
    this.viewport.addEventListener("scroll", this.handleScroll);

    if (this.dynamicHeight) {
      this.setupResizeObserver();
    }
  }

  /**
   * Unbind event listeners
   */
  private unbindEvents(): void {
    this.viewport.removeEventListener("scroll", this.handleScroll);
  }

  /**
   * Handle scroll event
   */
  private handleScroll = (): void => {
    this.scrollTop = this.viewport.scrollTop;

    // Fire near-bottom change callback
    const wasNearBottom = this._isNearBottom;
    this._isNearBottom = this.isNearBottom();
    if (wasNearBottom !== this._isNearBottom) {
      this.onNearBottomChange?.(this._isNearBottom);
    }

    if (!this.isScrolling) {
      this.isScrolling = true;
      this.updateViewport();
    }

    // Debounce scroll end
    if (this.scrollTimeout) {
      clearTimeout(this.scrollTimeout);
    }
    this.scrollTimeout = setTimeout(() => {
      this.isScrolling = false;
      this.updateViewport();
    }, 100);
  };

  /**
   * Setup ResizeObserver for dynamic heights
   */
  private setupResizeObserver(): void {
    if (typeof ResizeObserver === "undefined") {
      return;
    }

    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const target = entry.target as HTMLElement;
        const id = target.dataset.virtualId;
        if (id) {
          const newHeight = entry.contentRect.height;
          const oldHeight = this.itemHeights.get(id);

          if (oldHeight !== newHeight) {
            this.itemHeights.set(id, newHeight);
            this.onItemHeightChange?.(id, newHeight);
            this.calculateTotalHeight();
            this.updateViewport();
          }
        }
      }
    });
  }

  /**
   * Calculate the total height of all items
   */
  private calculateTotalHeight(): void {
    let total = 0;
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const height = this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
      total += height;
    }

    // Add streaming elements height
    for (const [id, element] of this.streamingItems) {
      const height = this.itemHeights.get(id) ?? element.offsetHeight ?? 80;
      total += height;
    }

    this.totalHeight = total;
  }

  /**
   * Get the height of an item
   */
  private getItemHeight(item: VirtualItem<T>, index: number): number {
    if (item.height !== undefined) {
      return item.height;
    }

    if (this.itemHeights.has(item.id)) {
      return this.itemHeights.get(item.id)!;
    }

    if (typeof this.itemHeight === "function") {
      return this.itemHeight(item, index);
    }

    return this.defaultItemHeight;
  }

  /**
   * Measure item heights (for dynamic sizing)
   */
  private measureItemHeights(): void {
    for (const [id, element] of this.itemMap) {
      const height = element.offsetHeight;
      if (height > 0) {
        this.itemHeights.set(id, height);
      }
    }
  }

  /**
   * Get viewport state
   */
  private getViewportState(): ViewportState {
    this.viewportHeight = this.viewport.clientHeight;

    // Find the range of visible items
    let startIndex = 0;
    let endIndex = 0;
    let offset = 0;

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const height = this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);

      if (offset + height > this.scrollTop) {
        startIndex = Math.max(0, i - this.overscan);
        break;
      }

      offset += height;
    }

    offset = 0;
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const height = this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);

      if (offset >= this.scrollTop + this.viewportHeight) {
        endIndex = Math.min(this.items.length - 1, i + this.overscan);
        break;
      }

      offset += height;
    }

    if (endIndex === 0) {
      endIndex = Math.min(this.items.length - 1, this.items.length - 1 + this.overscan);
    }

    return {
      scrollTop: this.scrollTop,
      viewportHeight: this.viewportHeight,
      startIndex,
      endIndex,
    };
  }

  /**
   * Update the viewport based on scroll position
   */
  private updateViewport(): void {
    const state = this.getViewportState();

    // Calculate offset before first item
    let offsetBefore = 0;
    for (let i = 0; i < state.startIndex; i++) {
      const item = this.items[i];
      offsetBefore += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
    }

    // Update spacers
    this.spacerBefore.style.height = `${offsetBefore}px`;

    let offsetAfter = 0;
    for (let i = state.endIndex + 1; i < this.items.length; i++) {
      const item = this.items[i];
      offsetAfter += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
    }
    this.spacerAfter.style.height = `${offsetAfter}px`;

    // Render visible items
    this.renderRange(state.startIndex, state.endIndex);
  }

  /**
   * Render a range of items
   */
  private renderRange(startIndex: number, endIndex: number): void {
    // Remove items outside the range, but keep streaming items
    const idsToKeep = new Set<string>();
    for (let i = startIndex; i <= endIndex; i++) {
      if (this.items[i]) {
        idsToKeep.add(this.items[i].id);
      }
    }

    // Add streaming item IDs to keep - prevent their removal during re-render
    for (const id of this.streamingItems.keys()) {
      idsToKeep.add(id);
    }

    for (const [id, element] of this.itemMap) {
      if (!idsToKeep.has(id)) {
        element.remove();
        this.itemMap.delete(id);
      }
    }

    // Add items in the range
    let currentOffset = 0;
    for (let i = 0; i < startIndex; i++) {
      const item = this.items[i];
      currentOffset += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
    }

    for (let i = startIndex; i <= endIndex; i++) {
      const item = this.items[i];
      if (!item) continue;

      // Skip if already rendered
      if (this.itemMap.has(item.id)) {
        // Update position
        const element = this.itemMap.get(item.id)!;
        element.style.position = "absolute";
        element.style.top = `${currentOffset}px`;
        element.style.width = "100%";
        element.style.boxSizing = "border-box";
        currentOffset += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
        continue;
      }

      // Create element
      const element = this.renderItem(item, i);
      element.dataset.virtualId = item.id;
      element.style.position = "absolute";
      element.style.top = `${currentOffset}px`;
      element.style.width = "100%";
      element.style.boxSizing = "border-box";
      element.style.left = "0";
      element.style.right = "0";

      this.viewport.appendChild(element);
      this.itemMap.set(item.id, element);

      // Observe for size changes
      if (this.resizeObserver) {
        this.resizeObserver.observe(element);
      }

      currentOffset += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
    }
  }

  /**
   * Render a specific item at index
   */
  private renderItemAtIndex(index: number): void {
    const item = this.items[index];
    if (!item || !this.itemMap.has(item.id)) return;

    const oldElement = this.itemMap.get(item.id)!;
    const newElement = this.renderItem(item, index);

    // Copy position
    newElement.style.position = oldElement.style.position;
    newElement.style.top = oldElement.style.top;
    newElement.style.width = oldElement.style.width;
    newElement.style.boxSizing = oldElement.style.boxSizing;
    newElement.style.left = oldElement.style.left;
    newElement.style.right = oldElement.style.right;

    newElement.dataset.virtualId = item.id;

    // Replace
    oldElement.replaceWith(newElement);
    this.itemMap.set(item.id, newElement);

    // Observe for size changes
    if (this.resizeObserver) {
      this.resizeObserver.observe(newElement);
    }
  }

  /**
   * Clear all rendered items
   */
  private clearRenderedItems(): void {
    for (const element of this.itemMap.values()) {
      element.remove();
    }
    this.itemMap.clear();
  }
}
