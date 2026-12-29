import { describe, expect, it } from "vitest";
import { RecentEventIds } from "../../../src/live/recent-event-ids";

function filled(count: number): RecentEventIds {
  const ids = new RecentEventIds();
  for (let index = 0; index < count; index += 1) ids.remember(`${index}`);
  return ids;
}

describe("RecentEventIds", () => {
  it("says whether an id is new", () => {
    const ids = new RecentEventIds();

    expect(ids.remember("a")).toBe(true);
    expect(ids.remember("a")).toBe(false);
    expect(ids.remember("b")).toBe(true);
  });

  it("remembers 1000 ids", () => {
    expect(filled(1_000).remember("0")).toBe(false);
  });

  it("forgets the oldest once there are more", () => {
    const ids = filled(1_001);

    expect(ids.remember("1")).toBe(false);
    expect(ids.remember("0")).toBe(true);
  });

  it("does not make an id younger by seeing it again", () => {
    const ids = filled(1_000);
    ids.remember("0");

    ids.remember("new");

    expect(ids.remember("0")).toBe(true);
  });
});
