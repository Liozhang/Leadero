/**
 * Zotero 8 Advanced Search Integration
 *
 * Advanced search capabilities with complex queries and SearchContext
 */

export type SearchOperator =
  | "is" | "isNot" | "contains" | "doesNotContain"
  | "startsWith" | "endsWith"
  | "within" | "before" | "after"
  | "any" | "all" | "true" | "false";

export interface SearchCondition {
  field: string;
  operator: SearchOperator;
  value: string | number | boolean;
  not?: boolean;
}

export interface SearchResultItem {
  id: number;
  type: string;
  title: string;
  creators: Array<{ firstName: string; lastName: string }>;
  year?: string;
  abstractNote?: string;
  tags: Array<{ tag: string }>;
  score?: number;
}

export interface SearchContextOptions {
  includeParents?: boolean;
  includeChildren?: boolean;
  includeNotes?: boolean;
  maxResults?: number;
  libraryID?: number;
}

class AdvancedSearchManager {
  createSearch(): Zotero.Search {
    return new Zotero.Search();
  }

  buildSearch(conditions: SearchCondition[]): Zotero.Search {
    const search = this.createSearch();

    for (const condition of conditions) {
      const operator = this.mapOperator(condition.operator);
      // Use any to bypass type checking for Zotero.Search.addCondition
      (search as any).addCondition(
        condition.field,
        operator,
        String(condition.value)
      );
    }

    return search;
  }

  private mapOperator(operator: SearchOperator): string {
    const operatorMap: Record<SearchOperator, string> = {
      is: "is",
      isNot: "isNot",
      contains: "contains",
      doesNotContain: "doesNotContain",
      startsWith: "beginsWith",
      endsWith: "endsWith",
      within: "within",
      before: "before",
      after: "after",
      any: "any",
      all: "all",
      true: "true",
      false: "false",
    };
    return operatorMap[operator] || operator;
  }

  async search(
    conditions: SearchCondition[],
    context?: SearchContextOptions
  ): Promise<SearchResultItem[]> {
    const search = this.buildSearch(conditions);

    try {
      const results = await search.search();
      const itemIDs = results.map((id: any) => typeof id === "number" ? id : parseInt(id));

      // Apply max results if specified
      let filteredIDs = itemIDs;
      if (context?.maxResults && itemIDs.length > context.maxResults) {
        filteredIDs = itemIDs.slice(0, context.maxResults);
      }

      const items = await Zotero.Items.getAsync(filteredIDs);
      return items.map(item => this.formatSearchResult(item));
    } catch (e) {
      return [];
    }
  }

  private formatSearchResult(item: Zotero.Item): SearchResultItem {
    return {
      id: item.id,
      type: item.itemType || "unknown",
      title: item.getField("title") || "Untitled",
      creators: (item.getCreators?.() || []).map((c: any) => ({
        firstName: c.firstName || "",
        lastName: c.lastName || "",
      })),
      year: this.extractYear(item.getField("date") || ""),
      abstractNote: item.getField("abstractNote") || undefined,
      tags: item.getTags().map((t: any) => ({ tag: t.tag })),
    };
  }

  private extractYear(dateStr: string): string | undefined {
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : undefined;
  }

  async searchFullText(
    query: string,
    options: SearchContextOptions = {}
  ): Promise<SearchResultItem[]> {
    return await this.search(
      [{ field: "fulltextWord", operator: "contains", value: query }],
      options
    );
  }

  async searchByTags(
    tags: string[],
    matchAll: boolean = false,
    options: SearchContextOptions = {}
  ): Promise<SearchResultItem[]> {
    const operator: SearchOperator = matchAll ? "all" : "any";
    return await this.search(
      [{ field: "tag", operator, value: tags.join(" || ") }],
      options
    );
  }

  async searchByDateRange(
    field: "dateAdded" | "dateModified",
    startDate: string,
    endDate: string,
    options: SearchContextOptions = {}
  ): Promise<SearchResultItem[]> {
    const conditions: SearchCondition[] = [
      { field, operator: "after", value: startDate },
      { field, operator: "before", value: endDate },
    ];

    return await this.search(conditions, options);
  }

  async searchWithAttachments(
    attachmentType: "pdf" | "any" = "pdf",
    options: SearchContextOptions = {}
  ): Promise<SearchResultItem[]> {
    const conditions: SearchCondition[] = [
      { field: "attachmentType", operator: "is", value: attachmentType },
    ];

    return await this.search(conditions, options);
  }

  async searchWithNotes(
    keyword?: string,
    options: SearchContextOptions = {}
  ): Promise<SearchResultItem[]> {
    const conditions: SearchCondition[] = [
      { field: "note", operator: keyword ? "contains" : "true", value: keyword || "" },
    ];

    return await this.search(conditions, options);
  }

  async findSimilar(
    itemID: number,
    maxResults: number = 10,
    options: SearchContextOptions = {}
  ): Promise<SearchResultItem[]> {
    const item = Zotero.Items.get(itemID);
    if (!item) return [];

    const tags = item.getTags().map((t: any) => t.tag);
    if (tags.length === 0) return [];

    // Search for items with matching tags (exclude original item)
    const results = await this.searchByTags(tags.slice(0, 3), false, {
      ...options,
      maxResults: maxResults + 1,
    });

    return results.filter(r => r.id !== itemID).slice(0, maxResults);
  }

  query(): QueryBuilder {
    return new QueryBuilder(this);
  }

  async saveSearch(
    name: string,
    conditions: SearchCondition[],
    description?: string
  ): Promise<number> {
    const search = this.buildSearch(conditions);
    search.name = name;
    if (description) {
      (search as any).description = description;
    }

    await search.saveTx();
    return search.id;
  }

  async getSavedSearches(): Promise<Array<{ id: number; name: string; description?: string }>> {
    try {
      const searches = await (Zotero as any).Searches.getAll(Zotero.Libraries.userLibraryID) || [];
      return searches.map((s: any) => ({
        id: s.id,
        name: s.name,
        description: s.description,
      }));
    } catch (e) {
      return [];
    }
  }

  async executeSavedSearch(searchID: number): Promise<SearchResultItem[]> {
    try {
      const search = await (Zotero as any).Searches.getAsync(searchID);
      if (!search) return [];

      const results = await search.search();
      const itemIDs = results.map((id: any) => typeof id === "number" ? id : parseInt(id));
      const items = await Zotero.Items.getAsync(itemIDs);

      // items should be an array, but handle single item case
      const itemList = Array.isArray(items) ? items : [items];
      return itemList.map((item: any) => this.formatSearchResult(item));
    } catch (e) {
      return [];
    }
  }

  async deleteSavedSearch(searchID: number): Promise<boolean> {
    try {
      const search = await (Zotero as any).Searches.getAsync(searchID);
      if (!search) return false;

      await search.eraseTx();
      return true;
    } catch (e) {
      return false;
    }
  }
}

class QueryBuilder {
  private conditions: SearchCondition[] = [];
  private context: SearchContextOptions = {};

  constructor(private manager: AdvancedSearchManager) {}

  where(field: string, operator: SearchOperator, value: string | number | boolean): this {
    this.conditions.push({ field, operator, value });
    return this;
  }

  hasTag(...tags: string[]): this {
    this.conditions.push({
      field: "tag",
      operator: "any",
      value: tags.join(" || "),
    });
    return this;
  }

  hasAllTags(...tags: string[]): this {
    this.conditions.push({
      field: "tag",
      operator: "all",
      value: tags.join(" && "),
    });
    return this;
  }

  inCollection(collectionID: number): this {
    this.conditions.push({
      field: "collectionID",
      operator: "is",
      value: collectionID,
    });
    return this;
  }

  withFullText(text: string): this {
    this.conditions.push({
      field: "fulltextWord",
      operator: "contains",
      value: text,
    });
    return this;
  }

  withNotes(keyword: string): this {
    this.conditions.push({
      field: "note",
      operator: "contains",
      value: keyword,
    });
    return this;
  }

  withPDF(): this {
    this.conditions.push({
      field: "attachmentType",
      operator: "is",
      value: "pdf",
    });
    return this;
  }

  modifiedWithin(days: number): this {
    const date = new Date();
    date.setDate(date.getDate() - days);
    this.conditions.push({
      field: "dateModified",
      operator: "after",
      value: date.toISOString().split("T")[0],
    });
    return this;
  }

  limit(n: number): this {
    this.context.maxResults = n;
    return this;
  }

  includeParents(): this {
    this.context.includeParents = true;
    return this;
  }

  includeChildren(): this {
    this.context.includeChildren = true;
    return this;
  }

  async execute(): Promise<SearchResultItem[]> {
    return await this.manager.search(this.conditions, this.context);
  }
}

const advancedSearch = new AdvancedSearchManager();

export default advancedSearch;
export { AdvancedSearchManager };
