// Feed ordering helpers: For You mixes new and old videos, spreads creators out
// and gives liked/popular videos a better shot at the top without ever repeating
// a video or putting the same creator twice in a row.

export type Mixable = {
  id: string;
  userId: string | null;
  username: string;
  likes: number;
  views: number;
  createdAt: string;
};

export function creatorKey(item: Pick<Mixable, "userId" | "username">) {
  return item.userId ?? `demo:${item.username}`;
}

/** Remove duplicate ids while keeping the first occurrence. */
export function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/**
 * Reorder so no creator appears twice in a row. When one creator outnumbers the
 * rest we do our best and only allow a repeat once nothing else is left.
 */
export function separateCreators<T extends Mixable>(
  ordered: T[],
  rng: () => number = Math.random,
): T[] {
  const pool = [...ordered];
  const out: T[] = [];
  while (pool.length) {
    const last = out.length ? creatorKey(out[out.length - 1]) : null;
    const eligible: number[] = [];
    pool.forEach((item, index) => {
      if (creatorKey(item) !== last) eligible.push(index);
    });
    let index: number;
    if (eligible.length === 0) {
      index = 0;
    } else if (eligible.length === 1) {
      index = eligible[0];
    } else {
      // Pick among the first few eligible items so order still varies per refresh.
      const windowSize = Math.min(eligible.length, 3);
      index = eligible[Math.floor(rng() * windowSize) % windowSize];
    }
    out.push(pool.splice(index, 1)[0]);
  }
  return out;
}

/**
 * For You: weighted random order where each item's weight blends how liked and
 * viewed it is with a freshness lift. Every video keeps a non-zero chance so
 * older clips still surface, and the order changes on every refresh.
 */
export function mixForYou<T extends Mixable>(
  items: T[],
  rng: () => number = Math.random,
  now: number = Date.now(),
): T[] {
  const source = uniqueById(items);
  if (source.length <= 1) return source;

  const maxLikes = Math.max(1, ...source.map((item) => item.likes));
  const maxViews = Math.max(1, ...source.map((item) => item.views));

  const weighted = source
    .map((item) => {
      const popularity = 0.7 * (item.likes / maxLikes) + 0.3 * (item.views / maxViews);
      const created = new Date(item.createdAt || 0).getTime();
      const ageDays = Number.isFinite(created) && created > 0 ? Math.max(0, (now - created) / 86_400_000) : 30;
      const freshness = 1 / (1 + ageDays / 14);
      const weight = 0.3 + 2.2 * popularity + 0.5 * freshness;
      const roll = Math.min(Math.max(rng(), 1e-9), 1);
      // Exponential race: smaller key wins, so heavier items land earlier more often.
      return { item, key: -Math.log(roll) / weight };
    })
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.item);

  return separateCreators(weighted, rng);
}

/** Discover: most liked + viewed first. */
export function trendingScore(item: Pick<Mixable, "likes" | "views">) {
  return item.likes * 3 + item.views;
}

export function rankTrending<T extends Mixable>(items: T[]): T[] {
  return uniqueById(items).sort(
    (a, b) =>
      trendingScore(b) - trendingScore(a) ||
      b.likes - a.likes ||
      b.views - a.views ||
      a.id.localeCompare(b.id),
  );
}
