/**
 * VirtualList - Virtual Scrolling Component
 *
 * Efficiently renders large lists by only displaying visible items.
 * Uses windowing technique to maintain performance with thousands of items.
 *
 * Layout: normal document flow with spacer elements.
 * - spacer-before: fills the space of items above the visible range
 * - visible items: rendered in normal flow (no height estimation needed)
 * - spacer-after: fills the space of items below the visible range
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
  /** Convenience access for common data fields (optional) */
  content?: string;
}

/**
 * Virtual list configuration
 */
export interface VirtualListConfig<T = any> {
  /** Container element */
  container: HTMLElement;
  /** Item height (fixed or average) — only used for non-visible items in spacers */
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
  private pinnedElements = new Set<string>();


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
    const newIds = new Set(items.map(i => i.id));
    // Preserve cached heights for items that still exist
    for (const id of this.itemHeights.keys()) {
      if (!newIds.has(id)) this.itemHeights.delete(id);
    }
    this.items = items;
    this.itemCount = items.length;

    // Clear and re-render
    this.clearRenderedItems();
    this.updateViewport();
  }

  /**
   * Append items to the list
   */
  appendItems(items: VirtualItem<T>[]): void {
    this.items.push(...items);
    this.itemCount = this.items.length;

    this.updateViewport();
  }

  /**
   * Prepend items to the list
   */
  prependItems(items: VirtualItem<T>[]): void {
    this.items.unshift(...items);
    this.itemCount = this.items.length;

    this.updateViewport();
  }

  /**
   * Update a specific item
   */
  updateItem(id: string, data: Partial<T>): void {
    const index = this.items.findIndex(item => item.id === id);
    if (index === -1) return;

    this.items[index] = {
      ...this.items[index],
      data: { ...this.items[index].data, ...data }
    };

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
    // If the item is currently in the DOM, use native scrollIntoView
    const element = this.itemMap.get(id);
    if (element) {
      const block = alignment === "center" ? "center" : alignment === "end" ? "end" : "start";
      element.scrollIntoView({ block, behavior: "auto" } as any);
      this.scrollTop = this.viewport.scrollTop;
      return;
    }

    // Item not in DOM — calculate scroll position from cached heights
    const index = this.items.findIndex(item => item.id === id);
    if (index === -1) return;

    let scrollTop = 0;
    for (let i = 0; i < index; i++) {
      scrollTop += this.itemHeights.get(this.items[i].id) ?? this.getItemHeight(this.items[i], i);
    }

    const itemHeight = this.itemHeights.get(this.items[index].id) ?? this.getItemHeight(this.items[index], index);

    switch (alignment) {
      case "center":
        scrollTop -= (this.viewportHeight - itemHeight) / 2;
        break;
      case "end":
        scrollTop -= this.viewportHeight - itemHeight;
        break;
      case "auto":
        if (scrollTop < this.scrollTop) {
          // Item is above viewport
        } else if (scrollTop + itemHeight > this.scrollTop + this.viewportHeight) {
          scrollTop -= this.viewportHeight - itemHeight;
        } else {
          return; // Already visible
        }
        break;
    }

    scrollTop = Math.max(0, scrollTop);
    this.viewport.scrollTop = scrollTop;
  }

  /**
   * Scroll to bottom
   */
  scrollToBottom(): void {
    this.viewport.scrollTop = this.viewport.scrollHeight;
  }

  /**
   * Check if user is near the bottom of the list (within threshold pixels)
   */
  isNearBottom(threshold: number = 100): boolean {
    return this.viewport.scrollHeight - this.scrollTop - this.viewportHeight <= threshold;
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

    this.clearRenderedItems();
    this.pinnedElements.clear();
    this.viewport.remove();
  }

  /**
   * Remove a previously pinned element (e.g., cancelled live progress).
   * Cleans up pinnedElements, itemMap, and itemHeights.
   */
  removeRawElement(el: HTMLElement): void {
    const id = el.dataset.virtualId;
    if (id) {
      this.pinnedElements.delete(id);
      this.itemMap.delete(id);
      this.itemHeights.delete(id);
    }
  }

  /**
   * Append a pre-rendered DOM element to the viewport (before spacerAfter).
   * Pinned elements are never removed by renderRange().
   * They also contribute to spacer height calculations so they don't
   * overlap with regular items.
   */
  appendRawElement(el: HTMLElement): void {
    const id = `raw-${this.items.length}-${Date.now()}`;
    el.dataset.virtualId = id;
    el.style.width = "100%";
    el.style.boxSizing = "border-box";
    this.itemMap.set(id, el);
    this.pinnedElements.add(id);
    this.viewport.insertBefore(el, this.spacerAfter);

    // Measure and cache height
    const h = el.offsetHeight;
    if (h > 0) {
      this.itemHeights.set(id, h);
    }
  }

  /**
   * Get the first pinned element in DOM order (the one closest to
   * the items, right before spacerAfter). Returns null if none.
   */
  private getFirstPinnedElement(): HTMLElement | null {
    for (const id of this.pinnedElements) {
      const el = this.itemMap.get(id);
      if (el) return el;
    }
    return null;
  }

  /**
   * Get the total height of all pinned elements.
   * Re-measures each time (pinned elements like live progress may grow
   * between renderRange calls via innerHTML updates).
   */
  private getPinnedHeight(): number {
    let total = 0;
    for (const id of this.pinnedElements) {
      const el = this.itemMap.get(id);
      if (el) {
        const h = el.offsetHeight;
        if (h > 0) this.itemHeights.set(id, h);
        total += this.itemHeights.get(id) ?? 0;
      }
    }
    return total;
  }

  // ========================================================================
  // Private Methods
  // ========================================================================

  /**
   * Render the initial structure.
   * DOM order: spacerBefore → [visible items] → spacerAfter
   */
  private render(): void {
    this.viewport = this.doc.createElement("div");
    this.viewport.className = "virtual-list-viewport";
    this.viewport.style.cssText = `
      flex: 1;
      min-height: 0;
      overflow: auto;
    `;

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
   * Setup ResizeObserver for dynamic heights.
   * Primarily used to detect height changes from window resizes
   * and lazy-loaded content (images, etc.).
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
            this.updateViewport();
          }
        }
      }
    });
  }

  /**
   * Get the height of an item.
   * Uses cached height if available, otherwise falls back to estimation.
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
   * Get viewport state — determine which items are visible.
   * Uses cached heights (from previous renders) for non-visible items.
   */
  private getViewportState(): ViewportState {
    // Always read fresh scroll position — cached this.scrollTop can be stale
    // when updateViewport is called from appendItems/setItems (not from handleScroll).
    this.scrollTop = this.viewport.scrollTop;
    this.viewportHeight = this.viewport.clientHeight;

    let startIndex = 0;
    let endIndex = 0;
    let offset = 0;
    let startFound = false;

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const height = this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);

      if (offset + height > this.scrollTop) {
        startIndex = Math.max(0, i - this.overscan);
        startFound = true;
        break;
      }

      offset += height;
    }

    // scrollTop exceeds all item heights — pinned elements add extra DOM height
    // beyond the virtual model. Calculate how many items should remain visible
    // above the pinned element so messages don't disappear from the viewport.
    if (!startFound && this.items.length > 0) {
      const pinnedH = this.getPinnedHeight();
      const itemSpace = Math.max(0, this.viewportHeight - pinnedH);

      if (itemSpace <= 0) {
        // Pinned element fills entire viewport — show last overscan+1 items
        // (they sit above the viewport, ready if user scrolls up).
        startIndex = Math.max(0, this.items.length - 1 - this.overscan);
      } else {
        // Walk backwards from the end to find how many items fit in the
        // space above the pinned element.
        let accum = 0;
        let count = 0;
        for (let i = this.items.length - 1; i >= 0 && accum < itemSpace; i--) {
          accum += this.itemHeights.get(this.items[i].id) ?? this.getItemHeight(this.items[i], i);
          count++;
        }
        startIndex = Math.max(0, this.items.length - count - this.overscan);
      }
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
   * Update the viewport based on scroll position.
   */
  private updateViewport(): void {
    const state = this.getViewportState();
    this.renderRange(state.startIndex, state.endIndex);
  }

  /**
   * Render a range of items using normal document flow.
   *
   * Layout: spacerBefore → items[startIndex..endIndex] → spacerAfter
   *
   * Items are NOT absolutely positioned. The browser handles all layout
   * naturally, so no height estimation is needed for visible items.
   * Heights are measured synchronously after rendering and cached for
   * spacer calculations when items scroll out of view.
   */
  private renderRange(startIndex: number, endIndex: number): void {
    // Determine which items to keep in the DOM
    const idsToKeep = new Set<string>();
    for (let i = startIndex; i <= endIndex; i++) {
      if (this.items[i]) {
        idsToKeep.add(this.items[i].id);
      }
    }

    // Remove items outside the range (skip pinned elements)
    for (const [id, element] of this.itemMap) {
      if (!idsToKeep.has(id) && !this.pinnedElements.has(id)) {
        element.remove();
        this.itemMap.delete(id);
      }
    }

    // Build a Set of IDs already in DOM for O(1) reference lookup
    const inDom = new Set<string>();
    for (const id of idsToKeep) {
      if (this.itemMap.has(id)) inDom.add(id);
    }

    // Create or reuse items, ensuring correct DOM order.
    // Pre-build a map of item-index → first-in-DOM sibling for O(n) ordering.
    let firstDomSibling: Map<number, string> | null = null;
    for (let i = endIndex; i >= startIndex; i--) {
      if (!this.items[i]) continue;
      if (!firstDomSibling) firstDomSibling = new Map();
      // The next item in range that's already in DOM becomes the ref for i
      for (let j = i + 1; j <= endIndex; j++) {
        if (this.items[j] && inDom.has(this.items[j].id)) {
          firstDomSibling.set(i, this.items[j].id);
          break;
        }
      }
    }

    // The boundary where regular items end and pinned content begins.
    // Items must be inserted before this node to maintain correct order:
    //   spacerBefore → items → pinned → spacerAfter
    const itemBoundary = this.getFirstPinnedElement() || this.spacerAfter;

    for (let i = startIndex; i <= endIndex; i++) {
      const item = this.items[i];
      if (!item) continue;

      const isNew = !this.itemMap.has(item.id);
      let element: HTMLElement;

      if (isNew) {
        element = this.renderItem(item, i);
        element.dataset.virtualId = item.id;
        element.style.width = "100%";
        element.style.boxSizing = "border-box";
        this.itemMap.set(item.id, element);
        inDom.add(item.id);

        if (this.resizeObserver) {
          this.resizeObserver.observe(element);
        }
      } else {
        element = this.itemMap.get(item.id)!;
      }

      // Find reference node: next in-DOM sibling, or itemBoundary
      const refId = firstDomSibling?.get(i);
      const refNode = refId ? this.itemMap.get(refId)! : itemBoundary;

      // Move element to correct position in the flow if needed.
      if (element.nextSibling !== refNode) {
        this.viewport.insertBefore(element, refNode);
      }
    }

    // Batch-read all heights after DOM mutations (single layout reflow)
    for (let i = startIndex; i <= endIndex; i++) {
      const item = this.items[i];
      if (!item || !this.itemMap.has(item.id)) continue;
      const el = this.itemMap.get(item.id)!;
      const h = el.offsetHeight;
      if (h > 0) {
        this.itemHeights.set(item.id, h);
      }
    }

    // Calculate and set spacer heights
    // Pinned elements are real DOM nodes before spacerAfter — their height
    // is already part of the document flow. Spacers only account for
    // non-rendered items in this.items[].

    let beforeH = 0;
    for (let i = 0; i < startIndex; i++) {
      const item = this.items[i];
      beforeH += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
    }
    this.spacerBefore.style.height = `${beforeH}px`;

    let afterH = 0;
    for (let i = endIndex + 1; i < this.items.length; i++) {
      const item = this.items[i];
      afterH += this.itemHeights.get(item.id) ?? this.getItemHeight(item, i);
    }
    this.spacerAfter.style.height = `${afterH}px`;
  }

  /**
   * Render a specific item at index (replace in-place)
   */
  private renderItemAtIndex(index: number): void {
    const item = this.items[index];
    if (!item || !this.itemMap.has(item.id)) return;

    const oldElement = this.itemMap.get(item.id)!;
    const newElement = this.renderItem(item, index);

    newElement.style.width = "100%";
    newElement.style.boxSizing = "border-box";
    newElement.dataset.virtualId = item.id;

    // Replace in DOM
    oldElement.replaceWith(newElement);
    this.itemMap.set(item.id, newElement);

    // Observe for size changes
    if (this.resizeObserver) {
      this.resizeObserver.observe(newElement);
    }

    // Measure and cache new height
    const h = newElement.offsetHeight;
    if (h > 0) {
      this.itemHeights.set(item.id, h);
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
