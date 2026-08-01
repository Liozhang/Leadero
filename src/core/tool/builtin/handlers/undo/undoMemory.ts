export function buildUndoMemory(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "record-profile-dimension": (ctx) => {
      const oldModel = ctx.preState;
      return {
        description: `Update profile dimension "${ctx.args.dimension}"`,
        revert: async () => {
          const { default: PM } = await import("../../../../memory/ProfileManager");
          if (oldModel) await (PM as any).saveModel(oldModel);
        },
      };
    },

    "remember-fact": (ctx) => {
      const oldFact = ctx.preState;
      const newId = ctx.result?.id;
      return {
        description: "Remember fact",
        revert: async () => {
          const { default: MM } = await import("../../../../memory/MemoryManager");
          await MM.initialize();
          if (oldFact) {
            await MM.updateFact(oldFact.id, oldFact.content);
          } else if (newId) {
            await MM.removeFact(newId);
          }
        },
      };
    },

    "forget-fact": (ctx) => {
      const oldFact = ctx.preState;
      if (!oldFact) return null;
      return {
        description: "Forget fact",
        revert: async () => {
          const { default: memoryStore } = await import("../../../../memory/MemoryStore");
          await memoryStore.create(oldFact);
        },
      };
    },

    "save-rule": (ctx) => {
      const ruleId = ctx.result?.id;
      if (!ruleId) return null;
      return {
        description: "Save rule",
        revert: async () => {
          const { default: MM } = await import("../../../../memory/MemoryManager");
          await MM.initialize();
          await MM.removeRule(ruleId);
        },
      };
    },

    "delete-rule": (ctx) => {
      const oldRule = ctx.preState;
      if (!oldRule) return null;
      return {
        description: "Delete rule",
        revert: async () => {
          const { default: memoryStore } = await import("../../../../memory/MemoryStore");
          await memoryStore.create(oldRule);
        },
      };
    },

    "record-knowledge": (ctx) => {
      const oldFact = ctx.preState;
      const key = ctx.result?.key;
      return {
        description: `Record knowledge "${ctx.args.concept}"`,
        revert: async () => {
          const { default: MM } = await import("../../../../memory/MemoryManager");
          await MM.initialize();
          if (oldFact) {
            await MM.updateFact(oldFact.id, oldFact.content);
          } else if (key) {
            const existing = await MM.getFactByKey(key);
            if (existing) await MM.removeFact(existing.id);
          }
        },
      };
    },

    "rss-subscribe": (ctx) => {
      const feedKey = ctx.result?.data?.feed?.key;
      if (!feedKey) return null;
      return {
        description: `Subscribe to RSS feed "${ctx.args.url}"`,
        revert: async () => {
          const { default: FeedAdapter } = await import("../../../../zotero/feedAdapter");
          await FeedAdapter.deleteFeed(feedKey);
        },
      };
    },
  };
}
