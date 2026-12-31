import { describe, expect, it } from "vitest";

import {
  creatorKey,
  firstCycle,
  mixForYou,
  nextCycle,
  rankTrending,
  uniqueById,
  type Mixable,
} from "@/lib/feed";

const day = 86_400_000;
const now = new Date("2026-12-26T00:00:00Z").getTime();

function item(id: string, userId: string, likes: number, ageDays: number, views = 10): Mixable {
  return {
    id,
    userId,
    username: `user_${userId}`,
    likes,
    views,
    createdAt: new Date(now - ageDays * day).toISOString(),
  };
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("feed mixing", () => {
  const items: Mixable[] = [
    item("a1", "a", 0, 120),
    item("a2", "a", 2, 60),
    item("b1", "b", 3, 30),
    item("b2", "b", 0, 90),
    item("c1", "c", 40, 2),
    item("c2", "c", 1, 5),
    item("d1", "d", 5, 14),
    item("d2", "d", 0, 200),
  ];

  it("keeps every video exactly once", () => {
    const mixed = mixForYou(items, seeded(1), now);
    expect(mixed).toHaveLength(items.length);
    expect(new Set(mixed.map((v) => v.id)).size).toBe(items.length);
  });

  it("mixes new and old rather than sorting by date", () => {
    const orders = Array.from({ length: 20 }, (_, index) =>
      mixForYou(items, seeded(index + 1), now),
    );
    const byDate = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    expect(orders.some((mixed) => mixed.map((v) => v.id).join(",") !== byDate.map((v) => v.id).join(","))).toBe(true);
    expect(orders.every((mixed) => mixed.some((v) => v.id === "a1"))).toBe(true); // oldest remains eligible
    expect(orders.some((mixed) => mixed[mixed.length - 1]?.id !== "a1")).toBe(true); // not always last
  });

  it("never puts the same creator twice in a row", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const mixed = mixForYou(items, seeded(seed), now);
      for (let i = 1; i < mixed.length; i++) {
        const current = mixed[i];
        const before = mixed[i - 1];
        if (!current || !before) throw new Error("missing video");
        expect(creatorKey(current)).not.toBe(creatorKey(before));
      }
    }
  });

  it("changes the order on refresh", () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      orders.add(mixForYou(items, seeded(seed), now).map((v) => v.id).join(","));
    }
    expect(orders.size).toBeGreaterThan(2);
  });

  it("favours the most liked video overall", () => {
    let firstPlace = 0;
    for (let seed = 1; seed <= 100; seed++) {
      if (mixForYou(items, seeded(seed), now)[0]?.id === "c1") firstPlace++;
    }
    expect(firstPlace).toBeGreaterThan(15);
  });

  it("handles single items and one-creator feeds", () => {
    expect(mixForYou([item("solo", "x", 1, 1)], seeded(3), now)).toHaveLength(1);
    const only = [item("x1", "x", 0, 1), item("x2", "x", 1, 2), item("x3", "x", 2, 3)];
    const mixed = mixForYou(only, seeded(4), now);
    expect(new Set(mixed.map((v) => v.id))).toEqual(new Set(["x1", "x2", "x3"]));
  });

  it("drops duplicates and ranks Discover by likes and views", () => {
    const [first, second] = items;
    if (!first || !second) throw new Error("missing video");
    expect(uniqueById([first, first, second])).toHaveLength(2);
    const ranked = rankTrending([
      item("low", "a", 0, 1, 5),
      item("popular", "b", 10, 40, 20),
      item("viewed", "c", 1, 3, 500),
    ]);
    expect(ranked.map((v) => v.id)).toEqual(["viewed", "popular", "low"]);
  });
});

describe("never-ending home feed", () => {
  const ids = ["a", "b", "c", "d", "e"];

  it("shows videos not watched yet first, then the watched ones", () => {
    const order = firstCycle(ids, new Set(["a", "c"]), seeded(5));
    expect(order.slice(0, 3)).toEqual(["b", "d", "e"]);
    expect(new Set(order.slice(3))).toEqual(new Set(["a", "c"]));
  });

  it("keeps going lap after lap with every video and never the same video twice in a row", () => {
    const rng = seeded(11);
    const watched: string[] = firstCycle(ids, new Set(), rng);
    for (let lap = 0; lap < 200; lap++) {
      const next = nextCycle(ids, watched[watched.length - 1] ?? null, rng);
      expect([...next].sort()).toEqual(ids);
      watched.push(...next);
    }
    for (let i = 1; i < watched.length; i++) expect(watched[i]).not.toBe(watched[i - 1]);
  });

  it("changes the order between laps", () => {
    const rng = seeded(2);
    const laps = new Set(Array.from({ length: 10 }, () => nextCycle(ids, null, rng).join(",")));
    expect(laps.size).toBeGreaterThan(3);
  });

  it("still loops when there is only one video", () => {
    expect(nextCycle(["solo"], "solo", seeded(1))).toEqual(["solo"]);
  });
});
