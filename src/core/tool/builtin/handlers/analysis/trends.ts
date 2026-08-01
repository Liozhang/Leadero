/** Analysis handlers — research trends. */

const handlers = {
  async researchTrends(args: {
    collectionId?: number;
    dimensions?: string[];
  }): Promise<any> {
    const dims = args.dimensions || ["year", "publicationType", "creator", "tag"];
    const result: any = {};

    // Collect items via Zotero API (Zotero 8 compatible)
    let items;
    if (args.collectionId) {
      const col = (Zotero as any).Collections.get(args.collectionId);
      if (!col) throw new Error(`Collection ${args.collectionId} not found`);
      items = col.getChildItems();
    } else {
      items = (await Zotero.Items.getAll(Zotero.Libraries.userLibraryID)).filter((i: any) => i.isRegularItem());
    }

    result.totalItems = items.length;

    // Year distribution
    if (dims.includes("year")) {
      const yearMap = new Map();
      for (const item of items) {
        const date = (item.getField("date") || "").slice(0, 4);
        if (/^\d{4}$/.test(date)) {
          yearMap.set(date, (yearMap.get(date) ?? 0) + 1);
        }
      }
      result.yearDistribution = Array.from(yearMap.entries())
        .map(([year, count]) => ({ year, count }))
        .sort((a, b) => a.year.localeCompare(b.year));
    }

    // Publication type distribution
    if (dims.includes("publicationType")) {
      const typeMap = new Map();
      for (const item of items) {
        const typeName = item.getItemType(true) || "other";
        typeMap.set(typeName, (typeMap.get(typeName) ?? 0) + 1);
      }
      result.typeDistribution = Array.from(typeMap.entries())
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
    }

    // Top authors
    if (dims.includes("creator")) {
      const authorMap = new Map();
      for (const item of items) {
        const creators = item.getCreators?.() || [];
        for (const c of creators) {
          if (c.creatorTypeID === (Zotero as any).CreatorTypes.getID("author")) {
            const name = [c.lastName, c.firstName].filter(Boolean).join(", ");
            if (name) authorMap.set(name, (authorMap.get(name) ?? 0) + 1);
          }
        }
      }
      result.topAuthors = Array.from(authorMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
    }

    // Top tags
    if (dims.includes("tag")) {
      const tagMap = new Map();
      for (const item of items) {
        const tags = item.getTags?.() || [];
        for (const t of tags) {
          tagMap.set(t.tag, (tagMap.get(t.tag) ?? 0) + 1);
        }
      }
      result.topTags = Array.from(tagMap.entries())
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 30);
    }

    return result;
  },
};

export default handlers;
