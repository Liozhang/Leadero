/** Analysis handlers — relationship graph. */

const handlers = {
  async buildRelationshipGraph(args: {
    seedItemIds?: number[];
    depth?: number;
    types?: string[];
    maxNodes?: number;
  }): Promise<any> {
    const maxNodes = args.maxNodes ?? 50;
    const depth = args.depth ?? 1;
    const types = args.types || ["relation", "author-cooccurrence", "tag-cooccurrence", "publication", "publisher"];
    const seeds = args.seedItemIds || [];

    const nodes = new Map<string, { id: string; title: string; type: string }>();
    const edges: Array<{ source: string; target: string; type: string; weight: number }> = [];
    const visitedItems = new Set<number>(seeds);

    function addNode(id: string, title: string, type: string) {
      if (!nodes.has(id) && nodes.size < maxNodes) {
        nodes.set(id, { id, title, type });
      }
    }
    function addEdge(source: string, target: string, type: string, weight: number = 1) {
      if (nodes.has(source) && nodes.has(target)) {
        edges.push({ source, target, type, weight });
      }
    }

    // Add seed nodes
    for (const id of seeds) {
      const item = Zotero.Items.get(id);
      if (item) {
        addNode(`item-${id}`, item.getField("title") || `Item ${id}`, "item");
      }
    }

    // BFS
    let frontier = [...seeds];
    for (let d = 0; d < depth && frontier.length > 0 && nodes.size < maxNodes; d++) {
      const nextFrontier: number[] = [];

      for (const itemId of frontier) {
        const item = Zotero.Items.get(itemId);
        if (!item) continue;

        // 1. Zotero relations
        if (types.includes("relation")) {
          try {
            const rels = item.getRelations();
            for (const [_pred, objs] of Object.entries(rels)) {
              for (const obj of objs as string[]) {
                // Resolve the URI's own libraryID — the object may live in a
                // group library, and pinning to userLibraryID silently
                // dropped those relations. Malformed URIs are skipped
                // (getURIItemLibraryKey throws on those, uri.js:393).
                let uriParts: { libraryID: number; key: string } | false = false;
                try {
                  uriParts = (Zotero as any).URI.getURIItemLibraryKey(obj);
                } catch (e) {
                  Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\relationshipGraph: " + e);
                  continue;
                }
                if (uriParts) {
                  const relatedItem = await Zotero.Items.getByLibraryAndKeyAsync(
                    uriParts.libraryID, uriParts.key
                  );
                  if (relatedItem && !visitedItems.has(relatedItem.id)) {
                    visitedItems.add(relatedItem.id);
                    nextFrontier.push(relatedItem.id);
                    addNode(`item-${relatedItem.id}`, relatedItem.getField("title") || `Item ${relatedItem.id}`, "item");
                    addEdge(`item-${itemId}`, `item-${relatedItem.id}`, "relation");
                  }
                }
              }
            }
          } catch (e) {
            Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\relationshipGraph: " + e);
            // Relations may fail
          }
        }

        // 2. Author co-occurrence
        if (types.includes("author-cooccurrence")) {
          const creators = item.getCreators();
          for (const c of creators) {
            const authorName = [c.lastName, c.firstName].filter(Boolean).join(", ");
            if (!authorName) continue;
            const authorKey = `author-${authorName}`;
            addNode(authorKey, authorName, "author");
            addEdge(`item-${itemId}`, authorKey, "authored-by");

            // Find other items by this author
            try {
              const creatorID = await (Zotero as any).Creators.getIDFromData(
                { firstName: c.firstName || "", lastName: c.lastName || "", fieldMode: c.fieldMode ?? 0 },
                false,
              );
              if (creatorID) {
                const coItems = await (Zotero as any).Creators.getItemsWithCreator(creatorID);
                for (const coId of coItems as number[]) {
                  if (coId !== itemId && !visitedItems.has(coId) && nodes.size < maxNodes) {
                    visitedItems.add(coId);
                    nextFrontier.push(coId);
                    const coItem = Zotero.Items.get(coId);
                    if (coItem) {
                      addNode(`item-${coId}`, coItem.getField("title") || `Item ${coId}`, "item");
                      addEdge(`item-${coId}`, authorKey, "authored-by");
                    }
                  }
                }
              }
            } catch (e) {
              Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\relationshipGraph: " + e);
              // Creator lookup may fail
            }
          }
        }

        // 3. Tag co-occurrence
        if (types.includes("tag-cooccurrence")) {
          for (const t of item.getTags()) {
            const tagName = (t as any).tag || t;
            addNode(`tag-${tagName}`, tagName, "tag");
            addEdge(`item-${itemId}`, `tag-${tagName}`, "has-tag");
          }
        }

        // 4. Publication / Journal
        if (types.includes("publication")) {
          const pub = item.getField("publicationTitle");
          if (pub) {
            addNode(`journal-${pub}`, pub, "journal");
            addEdge(`item-${itemId}`, `journal-${pub}`, "published-in");
          }
        }

        // 5. Publisher
        if (types.includes("publisher")) {
          const publisher = item.getField("publisher");
          if (publisher) {
            addNode(`publisher-${publisher}`, publisher, "publisher");
            addEdge(`item-${itemId}`, `publisher-${publisher}`, "published-by");
          }
        }
      }

      frontier = nextFrontier;
    }

    return {
      totalNodes: nodes.size,
      totalEdges: edges.length,
      nodes: [...nodes.values()],
      edges,
    };
  },
};

export default handlers;
