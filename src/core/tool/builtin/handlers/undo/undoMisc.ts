export function buildUndoMisc(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "brain-forget-concept": (ctx) => {
      const states = ctx.preState || [];
      if (!states.length) return null;
      return {
        description: `Forget ${states.length} concept(s)`,
        revert: async () => {
          const { default: ABS } = await import("../../../../brain/AcademicBrainStore");
          await ABS.initialize();
          for (const state of states) {
            try {
              // Use storeKnowledge (upsert) to restore concept data
              // It will assign a new id, but that's acceptable
              const newId = await ABS.storeKnowledge({
                concept: state.knowledge.concept,
                description: state.knowledge.description,
                level: state.knowledge.level,
                domain: state.knowledge.domain,
                confidence: state.knowledge.confidence,
                keywords: state.knowledge.keywords,
              });
              // Restore relations using storeRelation (upsert)
              for (const rel of state.relations) {
                // Map old ids to new ids based on which side the deleted concept was on
                const relSourceId = rel.sourceId === state.knowledge.id ? newId : rel.sourceId;
                const relTargetId = rel.targetId === state.knowledge.id ? newId : rel.targetId;
                await ABS.storeRelation(
                  relSourceId,
                  relTargetId,
                  rel.relationType,
                  rel.strength,
                  rel.description,
                );
              }
            } catch (e) {               Zotero.debug("[Leadero] " + e);  /* best-effort restore */ }
          }
        },
      };
    },
  };
}
