/**
 * Reading Scheduler handler.
 *
 * Thin wrapper around the lazily-imported ReadingScheduler module
 * (../../reading/ReadingScheduler). Distinct from handlers/reader.ts which
 * covers Reader/PDF navigation and reading-progress tracking; this file
 * covers only the next-read recommendation API.
 */

const handlers = {
  async suggestReadings(args: {
    count?: number;
    plan?: string;
  }): Promise<any> {
    const readingScheduler = (await import("../../../../reading/ReadingScheduler")).default;
    if (args.plan === "weekly") {
      return readingScheduler.generateWeeklyPlan();
    }
    return readingScheduler.suggestNextReads(args.count);
  },
};

export default handlers;
