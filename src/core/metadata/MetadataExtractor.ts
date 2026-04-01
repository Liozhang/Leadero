/**
 * Zotero Translate API Integration
 *
 * Automatic metadata extraction from URLs, DOIs, and identifiers
 */

export interface MetadataExtractionResult {
  success: boolean;
  itemType?: string;
  title?: string;
  creators?: Array<{
    firstName?: string;
    lastName?: string;
    creatorType?: string;
  }>;
  abstract?: string;
  year?: string;
  date?: string;
  publicationTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  isbn?: string;
  url?: string;
  tags?: string[];
  error?: string;
}

export type TranslationSource =
  | "url"
  | "doi"
  | "isbn"
  | "pmid"
  | "arxiv"
  | "manual";

class MetadataExtractor {
  private translationCache: Map<string, MetadataExtractionResult> = new Map();
  private cacheTimeout = 5 * 60 * 1000; // 5 minutes

  async extract(
    source: TranslationSource,
    identifier: string
  ): Promise<MetadataExtractionResult> {
    const cacheKey = `${source}:${identifier}`;

    const cached = this.translationCache.get(cacheKey);
    if (cached && Date.now() - (cached as any).timestamp < this.cacheTimeout) {
      return cached;
    }

    let result: MetadataExtractionResult;

    try {
      switch (source) {
        case "url":
          result = await this.extractFromURL(identifier);
          break;
        case "doi":
          result = await this.extractFromDOI(identifier);
          break;
        case "isbn":
          result = await this.extractFromISBN(identifier);
          break;
        case "pmid":
          result = await this.extractFromPMID(identifier);
          break;
        case "arxiv":
          result = await this.extractFromArXiv(identifier);
          break;
        case "manual":
          result = await this.extractManual(identifier);
          break;
        default:
          result = { success: false, error: "Unknown source type" };
      }
    } catch (e) {
      result = { success: false, error: (e as Error).message };
    }

    (result as any).timestamp = Date.now();
    this.translationCache.set(cacheKey, result);

    return result;
  }

  private async extractFromURL(url: string): Promise<MetadataExtractionResult> {
    const Translate = (Zotero as any).Translate;

    if (!Translate || !Translate.search) {
      throw new Error("Translate API not available");
    }


    const translators = await Translate.search(url);

    if (!translators || translators.length === 0) {
      return { success: false, error: "No translators found for URL" };
    }

    const translator = translators[0];
    const translate = new Translate.Web();

    return new Promise((resolve, reject) => {
      translate.setHandler("select", (trans: any, items: any[], callback: () => void) => {
        if (!items || items.length === 0) {
          reject(new Error("No items found"));
          return;
        }

        const item = items[0];
        resolve({
          success: true,
          itemType: item.itemType,
          title: item.title,
          creators: item.creators,
          abstract: item.abstractNote,
          date: item.date,
          publicationTitle: item.publicationTitle,
          volume: item.volume,
          issue: item.issue,
          pages: item.pages,
          doi: item.DOI,
          isbn: item.ISBN,
          url: item.url,
          tags: item.tags?.map((t: any) => t.tag) || [],
        });
      });

      translate.setHandler("error", (trans: any, error: any) => {
        reject(new Error(error));
      });

      translate.setHandler("translators", (trans: any, detected: any[]) => {
        trans.setTranslator(translator);
      });

      translate.translate(url);
    });
  }

  private async extractFromDOI(doi: string): Promise<MetadataExtractionResult> {

    const doiUrl = doi.startsWith("https://") || doi.startsWith("http://")
      ? doi
      : `https://doi.org/${doi}`;

    return await this.extractFromURL(doiUrl);
  }

  private async extractFromISBN(isbn: string): Promise<MetadataExtractionResult> {

    const Translate = (Zotero as any).Translate;
    if (!Translate || !Translate.search) {
      throw new Error("Translate API not available");
    }

    // Use Google Books API as fallback
    try {
      const response = await Zotero.HTTP.request(
        "GET",
        `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`,
        { headers: { Accept: "application/json" } }
      );

      if (response.status === 200 && response.responseText) {
        const data = JSON.parse(response.responseText);
        if (data.items && data.items.length > 0) {
          const info = data.items[0].volumeInfo;
          return {
            success: true,
            itemType: "book",
            title: info.title,
            creators: (info.authors || []).map((a: any) => ({
              firstName: a.split(" ").slice(0, -1).join(" "),
              lastName: a.split(" ").pop(),
              creatorType: "author",
            })),
            abstract: info.description,
            year: info.publishedDate?.substring(0, 4),
            isbn: isbn,
            tags: [],
          };
        }
      }
    } catch (e) {
    }

    // Fallback to Zotero translators
    return await this.extractFromURL(`https://worldcat.org/isbn/${isbn}`);
  }

  private async extractFromPMID(pmid: string): Promise<MetadataExtractionResult> {

    const url = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
    return await this.extractFromURL(url);
  }

  private async extractFromArXiv(arxivId: string): Promise<MetadataExtractionResult> {

    const arxivUrl = arxivId.startsWith("http")
      ? arxivId
      : `https://arxiv.org/abs/${arxivId}`;

    return await this.extractFromURL(arxivUrl);
  }

  private async extractManual(data: string): Promise<MetadataExtractionResult> {

    // Try to detect the type of input
    if (data.match(/^10\.\d{4,9}/)) {
      return await this.extractFromDOI(data);
    } else if (data.match(/\d{10,13}/)) {
      return await this.extractFromISBN(data);
    } else if (data.startsWith("http")) {
      return await this.extractFromURL(data);
    }

    return { success: false, error: "Could not identify input type" };
  }

  async autoDetect(input: string): Promise<MetadataExtractionResult> {
    if (input.match(/^10\.\d{4,9}/) || input.includes("doi.org/")) {
      const doi = input.replace(/.*doi\.org\//, "").replace(/.*doi\//, "");
      return await this.extract("doi", doi);
    }

    if (input.startsWith("http://") || input.startsWith("https://")) {
      return await this.extract("url", input);
    }

    if (input.match(/\d{4}\.\d{4,5}/) || input.includes("arxiv.org/")) {
      const arxivId = input.replace(/.*arxiv\.org\//, "").replace(/abs\//, "");
      return await this.extract("arxiv", arxivId);
    }

    if (input.match(/^(?:ISBN(?:-1[03])?:? )?(?=[0-9X]{10}$|(?=(?:[0-9]+[- ]?){3})[- 0-9X]{13}$)/i)) {
      const isbn = input.replace(/[^0-9X]/gi, "");
      return await this.extract("isbn", isbn);
    }

    // Detect PMID (PubMed ID)
    if (input.match(/^\d+$/) && input.length <= 8) {
      return await this.extract("pmid", input);
    }

    return { success: false, error: "Could not auto-detect input type" };
  }

  async batchExtract(
    inputs: Array<{ source: TranslationSource; identifier: string }>
  ): Promise<MetadataExtractionResult[]> {
    const results: MetadataExtractionResult[] = [];

    const batchSize = 3;
    for (let i = 0; i < inputs.length; i += batchSize) {
      const batch = inputs.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(({ source, identifier }) => this.extract(source, identifier))
      );
      results.push(...batchResults);

      if (i + batchSize < inputs.length) {
        await new Promise(resolve => (globalThis as any).setTimeout(resolve, 500));
      }
    }

    return results;
  }

  async createItemFromMetadata(
    metadata: MetadataExtractionResult,
    collectionID?: number
  ): Promise<number | null> {
    if (!metadata.success || !metadata.itemType) {
      return null;
    }

    try {
      // Create new item with type validation
      const itemType = metadata.itemType as any || "book";
      const item = new Zotero.Item(itemType);
      item.setField("title", metadata.title || "");

      if (metadata.creators) {
        for (const creator of metadata.creators) {
          (item as any).setCreator(
            item.getCreators?.()?.length || 0,
            {
            firstName: creator.firstName || "",
            lastName: creator.lastName || "",
            creatorType: creator.creatorType || "author"
            }
          );
        }
      }

      item.setField("abstractNote", metadata.abstract || "");
      item.setField("date", metadata.date || "");
      item.setField("publicationTitle", metadata.publicationTitle || "");
      item.setField("volume", metadata.volume || "");
      item.setField("issue", metadata.issue || "");
      item.setField("pages", metadata.pages || "");
      item.setField("DOI", metadata.doi || "");
      item.setField("ISBN", metadata.isbn || "");
      item.setField("url", metadata.url || "");

      if (metadata.tags) {
        for (const tag of metadata.tags) {
          item.addTag(tag);
        }
      }

      // Add to collection if specified
      if (collectionID !== undefined) {
        item.setCollections([collectionID]);
      }

      await item.saveTx();
      return item.id;
    } catch (e) {
      return null;
    }
  }

  async updateItemFromMetadata(
    itemID: number,
    metadata: MetadataExtractionResult
  ): Promise<boolean> {
    if (!metadata.success) {
      return false;
    }

    const item = Zotero.Items.get(itemID);
    if (!item) {
      return false;
    }

    try {
      // Update fields that are present in metadata
      if (metadata.title) item.setField("title", metadata.title);
      if (metadata.abstract) item.setField("abstractNote", metadata.abstract);
      if (metadata.date) item.setField("date", metadata.date);
      if (metadata.publicationTitle) item.setField("publicationTitle", metadata.publicationTitle);
      if (metadata.volume) item.setField("volume", metadata.volume);
      if (metadata.issue) item.setField("issue", metadata.issue);
      if (metadata.pages) item.setField("pages", metadata.pages);
      if (metadata.doi) item.setField("DOI", metadata.doi);
      if (metadata.isbn) item.setField("ISBN", metadata.isbn);
      if (metadata.url) item.setField("url", metadata.url);

      if (metadata.tags) {
        for (const tag of metadata.tags) {
          item.addTag(tag);
        }
      }

      await item.saveTx();
      return true;
    } catch (e) {
      return false;
    }
  }

  clearCache(): void {
    this.translationCache.clear();
  }

  getCacheSize(): number {
    return this.translationCache.size;
  }
}

const metadataExtractor = new MetadataExtractor();

export default metadataExtractor;
export { MetadataExtractor };
