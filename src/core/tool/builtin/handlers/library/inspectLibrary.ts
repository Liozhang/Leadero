/**
 * `inspect-library` handler — library perception in one tool.
 * Absorbs get-library-stats / library-health-report and adds the previously
 * unwired multi-library awareness (Zotero.Libraries.getAll — personal +
 * group libraries), the prerequisite for any group-library operation.
 */

import maintenanceHandlers from "../maintenance";

const handlers = {
  async inspectLibrary(args: {
    action?: "overview" | "health" | "libraries";
    libraryID?: number;
  }): Promise<any> {
    switch (args.action ?? "overview") {
      case "overview":
        return (maintenanceHandlers as any).libraryGetStats({ libraryID: args.libraryID });
      case "health":
        return (maintenanceHandlers as any).libraryHealthReport({ libraryID: args.libraryID });
      case "libraries": {
        const libraries = Zotero.Libraries.getAll() as any[];
        return {
          total: libraries.length,
          libraries: libraries.map((lib) => ({
            libraryID: lib.libraryID,
            name: lib.name,
            // Library.prototype.libraryType — Libraries.getType() is
            // deprecated and spams the debug log (libraries.js:192)
            type: lib.libraryType,
            editable: lib.editable,
            filesEditable: lib.filesEditable,
          })),
          note: "Use libraryID in other tools' libraryID parameters to scope operations to a group library.",
        };
      }
      default:
        throw new Error(`Unknown action "${args.action}". Use one of: overview, health, libraries.`);
    }
  },
};

export default handlers;
