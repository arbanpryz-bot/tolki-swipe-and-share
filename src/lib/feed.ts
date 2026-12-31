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
export function separateCreators<T extends Mixable>(ordered: T[]): T[] {
  const pool = [...ordered];
  const out: T[] = [];
  while (pool.length) {
    const previous = out[out.length - 1];
    const last = previous ? creatorKey(previous) : null;
    const eligible = pool
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => creatorKey(item) !== last);
    const candidates = eligible.length ? eligible : pool.map((item, index) => ({ item, index }));

    // Avoid a choice that would leave one creator with more than half of the
    // remaining slots; that is what can otherwise force an adjacent repeat.
    const safe = candidates.filter(({ index }) => {
      const remaining = pool.filter((_, i) => i !== index);
      const counts = new Map<string, number>();
      for (const item of remaining) {
        const key = creatorKey(item);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const slots = remaining.length;
      return Math.max(0, ...counts.values()) <= Math.ceil(slots / 2);
    });
    const choices = safe.length ? safe : candidates;
    // Keep the highest weighted eligible item first. Randomness already comes
    // from the weighted exponential ordering above; reshuffling this window
    // would dilute the popularity signal.
    const selected = choices[0];
    if (!selected) break;
    const [picked] = pool.splice(selected.index, 1);
    if (picked) out.push(picked);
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
      const weight = 0.2 + 5 * popularity + 0.5 * freshness;
      const roll = Math.min(Math.max(rng(), 1e-9), 1);
      // Exponential race: smaller key wins, so heavier items land earlier more often.
      return { item, key: -Math.log(roll) / weight };
    })
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.item);

  return separateCreators(weighted);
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

/** A copy of the list in random order. */
export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

/** First pass of the home feed: videos not watched yet keep their order, watched ones follow shuffled. */
export function firstCycle(
  ids: string[],
  seen: ReadonlySet<string>,
  rng: () => number = Math.random,
): string[] {
  const unique = [...new Set(ids)];
  return [
    ...unique.filter((id) => !seen.has(id)),
    ...shuffle(
      unique.filter((id) => seen.has(id)),
      rng,
    ),
  ];
}

/**
 * The next lap of the never-ending home feed: every video again in a new order,
 * never starting with the video that was just shown (unless it is the only one).
 */
export function nextCycle(
  ids: string[],
  lastId: string | null,
  rng: () => number = Math.random,
): string[] {
  const lap = shuffle([...new Set(ids)], rng);
  const head = lap[0];
  if (lap.length > 1 && head !== undefined && head === lastId) {
    const swapAt = 1 + Math.floor(rng() * (lap.length - 1));
    const other = lap[swapAt] ?? lap[1];
    if (other !== undefined) {
      lap[lap.indexOf(other)] = head;
      lap[0] = other;
    }
  }
  return lap;
}
