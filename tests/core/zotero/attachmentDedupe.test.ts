import { describe, it, expect } from "vitest";
import {
  groupByFileSize,
  groupByHash,
  pickKeepByDateAdded,
  partitionAnnotationsByConflict,
} from "../../../src/core/zotero/attachmentDedupe";

describe("groupByFileSize", () => {
  it("groups items by fileSize", () => {
    const items = [
      { id: 1, fileSize: 100 },
      { id: 2, fileSize: 200 },
      { id: 3, fileSize: 100 },
    ];
    const groups = groupByFileSize(items);
    expect(groups.size).toBe(2);
    expect(groups.get(100)!.map((i) => i.id)).toEqual([1, 3]);
    expect(groups.get(200)!.map((i) => i.id)).toEqual([2]);
  });

  it("returns empty map for empty input", () => {
    expect(groupByFileSize([]).size).toBe(0);
  });
});

describe("groupByHash", () => {
  it("groups by md5, excluding false (missing file)", () => {
    const items = [
      { id: 1, md5: "aaa" as const },
      { id: 2, md5: "bbb" as const },
      { id: 3, md5: "aaa" as const },
      { id: 4, md5: false as const }, // file missing
    ];
    const groups = groupByHash(items);
    expect(groups.size).toBe(2);
    expect(groups.get("aaa")!.map((i) => i.id)).toEqual([1, 3]);
    expect(groups.has("bbb")).toBe(true);
    // false-hash items excluded
    expect(groups.get("aaa")!.length + groups.get("bbb")!.length).toBe(3);
  });

  it("returns empty map when all items have missing files (md5=false)", () => {
    const items = [
      { id: 1, md5: false as const },
      { id: 2, md5: false as const },
    ];
    expect(groupByHash(items).size).toBe(0);
  });
});

describe("pickKeepByDateAdded", () => {
  it("keeps earliest dateAdded, returns rest as remove", () => {
    const items = [
      { id: 1, dateAdded: "2024-06-20 10:00:00" },
      { id: 2, dateAdded: "2023-01-15 08:00:00" }, // earliest
      { id: 3, dateAdded: "2024-06-25 12:00:00" },
    ];
    const result = pickKeepByDateAdded(items);
    expect(result.keep.id).toBe(2);
    expect(result.remove.map((i) => i.id)).toEqual([1, 3]);
  });

  it("returns null for empty input", () => {
    expect(pickKeepByDateAdded([])).toBeNull();
  });

  it("returns keep with empty remove for single item", () => {
    const items = [{ id: 1, dateAdded: "2023-01-15" }];
    const result = pickKeepByDateAdded(items);
    expect(result!.keep.id).toBe(1);
    expect(result!.remove).toEqual([]);
  });

  it("breaks ties by array order (keeps first when dateAdded equal)", () => {
    const items = [
      { id: 1, dateAdded: "2024-01-01 00:00:00" },
      { id: 2, dateAdded: "2024-01-01 00:00:00" }, // same timestamp
      { id: 3, dateAdded: "2024-01-02 00:00:00" },
    ];
    const result = pickKeepByDateAdded(items);
    expect(result!.keep.id).toBe(1); // first-occurring wins
    expect(result!.remove.map((i) => i.id)).toEqual([2, 3]);
  });
});

describe("partitionAnnotationsByConflict", () => {
  it("splits annotations by whether position collides with existing set", () => {
    const candidates = [
      { id: 1, position: '{"pageIndex":0,"rects":[[1,2,3,4]]}' },
      { id: 2, position: '{"pageIndex":1,"rects":[[5,6,7,8]]}' }, // collides
      { id: 3, position: '{"pageIndex":2,"rects":[[9,10,11,12]]}' },
    ];
    const existing = new Set(['{"pageIndex":1,"rects":[[5,6,7,8]]}']);
    const { migrated, skipped } = partitionAnnotationsByConflict(
      candidates,
      existing,
    );
    expect(migrated.map((a) => a.id)).toEqual([1, 3]);
    expect(skipped.map((a) => a.id)).toEqual([2]);
  });

  it("migrates all when no existing positions", () => {
    const candidates = [{ id: 1, position: "X" }];
    const { migrated, skipped } = partitionAnnotationsByConflict(
      candidates,
      new Set(),
    );
    expect(migrated.length).toBe(1);
    expect(skipped.length).toBe(0);
  });

  it("returns empty arrays for empty candidates", () => {
    const { migrated, skipped } = partitionAnnotationsByConflict(
      [],
      new Set(["some-position"]),
    );
    expect(migrated).toEqual([]);
    expect(skipped).toEqual([]);
  });
});
