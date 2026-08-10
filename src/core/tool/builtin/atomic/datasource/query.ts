/**
 * 4 shared datasource query tools — available to main Agent AND datasource-manager.
 *
 * Read-only, no audit/snapshot needed. All handlers return a structured
 * `{ success, ... } | { success: false, error, message }` envelope so the
 * agent can branch on `error` and surface `message` to the user.
 *
 * Dynamic imports avoid pulling Store singletons at module load (keeps
 * ToolManager initialization cheap and decouples from DB readiness).
 *
 * @module core/tool/builtin/atomic/datasource/query
 */

// Relative depth from src/core/tool/builtin/atomic/datasource/ to src/core/data/ is ../../../../data/.

export async function jcrQuery(args: {
  by: "issn" | "name" | "year";
  value: string | number;
  year?: number;
  limit?: number;
}): Promise<any> {
  const { default: jcrStore } = await import("../../../../data/JCRStore");
  try {
    if (args.by === "issn") {
      const record = await jcrStore.lookupByISSN(String(args.value), args.year);
      return { success: true, record };
    }
    if (args.by === "name") {
      const record = await jcrStore.lookupByName(String(args.value), args.year);
      return { success: true, record };
    }
    if (args.by === "year") {
      // List all records for a year (with limit).
      const limit = args.limit ?? 50;
      const { queryPlain } = await import("../../../../data/queryPlain");
      const rows = await queryPlain(
        `SELECT * FROM leadero_impact_factors WHERE jcr_year = ? LIMIT ?`,
        [Number(args.value), limit],
      );
      return { success: true, records: rows, count: rows.length };
    }
    return {
      success: false,
      error: "INVALID_BY",
      message: `by must be issn/name/year, got ${args.by}`,
    };
  } catch (e: any) {
    return {
      success: false,
      error: "QUERY_FAILED",
      message: String(e?.message ?? e),
    };
  }
}

export async function cassQuery(args: {
  by: "issn" | "name" | "year";
  value: string | number;
  year?: number;
}): Promise<any> {
  const { default: cassStore } = await import("../../../../data/CASSStore");
  try {
    if (args.by === "issn" || args.by === "name") {
      const record = await cassStore.lookup({
        [args.by === "issn" ? "issn" : "journalName"]: String(args.value),
        year: args.year,
      } as any);
      return { success: true, record };
    }
    // by=year: list.
    const { queryPlain } = await import("../../../../data/queryPlain");
    const rows = await queryPlain(
      `SELECT * FROM leadero_cass_quartiles WHERE cass_year = ? LIMIT 50`,
      [Number(args.value)],
    );
    return { success: true, records: rows, count: rows.length };
  } catch (e: any) {
    return {
      success: false,
      error: "QUERY_FAILED",
      message: String(e?.message ?? e),
    };
  }
}

export async function beallsQuery(args: {
  by: "name" | "url";
  value: string;
  table?: "journals" | "publishers" | "metrics";
}): Promise<any> {
  const { default: beallsStore } = await import("../../../../data/BeallsListStore");
  try {
    if (args.table === "publishers" || args.table === "metrics") {
      // Simple direct lookup on the publishers / metrics tables.
      const col = args.table === "publishers" ? "publisher_name" : "metric_name";
      const { queryPlain } = await import("../../../../data/queryPlain");
      const rows = await queryPlain(
        `SELECT * FROM leadero_bealls_${args.table} WHERE ${col} = ? LIMIT 10`,
        [String(args.value).toUpperCase()],
      );
      return { success: true, records: rows, count: rows.length };
    }
    // journals (or no table specified): use full checkItem.
    // checkItem signature: (publicationTitle, publisherName?, itemUrl?).
    const result =
      args.by === "url"
        ? await beallsStore.checkItem(null, null, String(args.value))
        : await beallsStore.checkItem(String(args.value));
    return {
      success: true,
      isPredatory: result.isPredatory,
      confidence: result.confidence,
      bestLayer: result.bestLayer,
      matches: result,
    };
  } catch (e: any) {
    return {
      success: false,
      error: "QUERY_FAILED",
      message: String(e?.message ?? e),
    };
  }
}

export async function warningQuery(args: {
  by: "name";
  value: string;
}): Promise<any> {
  const { default: warningStore } = await import("../../../../data/WarningListStore");
  try {
    const records = await warningStore.lookup(String(args.value));
    return { success: true, records, count: records.length };
  } catch (e: any) {
    return {
      success: false,
      error: "QUERY_FAILED",
      message: String(e?.message ?? e),
    };
  }
}
