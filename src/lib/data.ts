import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { rankTrending } from "@/lib/feed";
import { feedName } from "@/lib/username";

type Bucket = "videos" | "avatars";

// Storage is private: files are shown through short-lived links.
export function useMediaUrl(bucket: Bucket, path: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ["media", bucket, path],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    gcTime: 55 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path ?? "", 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  return data;
}

export async function uploadMedia(bucket: Bucket, userId: string, file: File) {
  const ext = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${userId}/${crypto.randomUUID()}.${ext || "bin"}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

export type ProfileRow = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_path: string | null;
  is_verified: boolean;
};

export function useProfile(userId: string) {
  return useQuery({
    queryKey: ["profile", userId],
    queryFn: async (): Promise<ProfileRow> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, bio, avatar_path, is_verified")
        .eq("id", userId)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

/** Find a profile by its @username (case-insensitive). Null when no such user. */
export async function fetchProfileByUsername(username: string): Promise<ProfileRow | null> {
  const clean = username.replace(/^@/, "").toLowerCase();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_path, is_verified")
    .eq("username", clean)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type FeedItem = {
  id: string;
  userId: string | null;
  storagePath: string | null;
  videoUrl: string | null;
  username: string;
  /** Display name, or the username when it is empty. */
  displayName: string;
  verified: boolean;
  avatarPath: string | null;
  caption: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  liked: boolean;
  saved: boolean;
  following: boolean;
  createdAt: string;
  /** The video whose sound this one uses: itself for an original sound. */
  soundId: string;
  /** Username of the person who made that sound. */
  soundOwner: string;
};

export const isUuid = (text: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text);

export const soundName = (owner: string) => `Original sound - @${owner}`;

export type FeedFilter = {
  mine?: boolean;
  /** Videos uploaded by this creator. */
  byUser?: string;
  following?: boolean;
  saved?: boolean;
  /** Videos this creator liked, newest liked first. */
  likedBy?: string;
  trending?: boolean;
  id?: string;
  search?: string;
  creatorId?: string;
  /** The original video of a sound plus every video that uses it. */
  sound?: string;
};

const VIDEO_COLUMNS =
  "id, user_id, storage_path, video_url, demo_username, caption, views, created_at, sound_source_video_id, profiles!videos_user_id_fkey(username, display_name, is_verified, avatar_path), likes(count), comments(count), saves(count)";

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

function orderBy<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const rank = new Map(ids.map((id, index) => [id, index]));
  return [...items].sort(
    (a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

function weightedForYou(items: FeedItem[]): FeedItem[] {
  const now = Date.now();
  return items
    .map((item) => {
      const ageDays = Math.max(0, (now - new Date(item.createdAt).getTime()) / 86_400_000);
      const freshness = 1 + 2.5 * Math.exp(-ageDays / 21);
      const engagement = 1 + Math.log1p(item.likes * 2 + item.comments * 3);
      const weight = freshness * engagement;
      return { item, rank: -Math.log(Math.max(Math.random(), Number.EPSILON)) / weight };
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

// Feed loaders. Everything is newest first, except Trending (liked + viewed),
// Liked (newest liked first), Saved (newest saved first) and For You, which is
// mixed on the home screen so the order is stable while you interact with a video.
export async function fetchFeed(userId: string, filter: FeedFilter = {}): Promise<FeedItem[]> {
  const [likes, follows, saves] = await Promise.all([
    supabase.from("likes").select("video_id").eq("user_id", userId),
    supabase.from("follows").select("following_id").eq("follower_id", userId),
    supabase
      .from("saves")
      .select("video_id, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);
  const failed = likes.error ?? follows.error ?? saves.error;
  if (failed) throw failed;
  const liked = new Set((likes.data ?? []).map((l) => l.video_id));
  const following = new Set((follows.data ?? []).map((f) => f.following_id));
  const savedOrder = (saves.data ?? []).map((s) => s.video_id);
  const saved = new Set(savedOrder);
  if (filter.following && following.size === 0) return [];
  if (filter.saved && saved.size === 0) return [];

  let likedOrder: string[] = [];
  if (filter.likedBy) {
    const { data, error } = await supabase
      .from("likes")
      .select("video_id, created_at")
      .eq("user_id", filter.likedBy)
      .order("created_at", { ascending: false });
    if (error) throw error;
    likedOrder = (data ?? []).map((row) => row.video_id);
    if (likedOrder.length === 0) return [];
  }

  let query = supabase.from("videos").select(VIDEO_COLUMNS);
  if (filter.mine) query = query.eq("user_id", userId);
  if (filter.creatorId) query = query.eq("user_id", filter.creatorId);
  if (filter.following) query = query.in("user_id", [...following]);
  if (filter.saved) query = query.in("id", savedOrder.slice(0, 200));
  if (filter.likedBy) query = query.in("id", likedOrder.slice(0, 200));
  if (filter.id) query = query.eq("id", filter.id);
  if (filter.sound) query = query.or(`id.eq.${filter.sound},sound_source_video_id.eq.${filter.sound}`);
  if (filter.search) query = query.ilike("caption", `%${escapeLike(filter.search)}%`);
  if (filter.trending) query = query.order("views", { ascending: false });
  const videos = await query.order("created_at", { ascending: false }).order("id").limit(1000);
  if (videos.error) throw videos.error;

  // Who made each sound: the owner of the original video.
  const owner = (v: { demo_username: string | null; profiles: { username: string } | null }) =>
    v.profiles?.username ?? v.demo_username ?? "tolki";
  const soundOwners = new Map(videos.data.map((v) => [v.id, owner(v)]));
  const missing = [
    ...new Set(
      videos.data.flatMap((v) =>
        v.sound_source_video_id && !soundOwners.has(v.sound_source_video_id)
          ? [v.sound_source_video_id]
          : [],
      ),
    ),
  ];
  if (missing.length) {
    const sources = await supabase
      .from("videos")
      .select("id, demo_username, profiles!videos_user_id_fkey(username)")
      .in("id", missing.slice(0, 200));
    if (sources.error) throw sources.error;
    for (const v of sources.data) soundOwners.set(v.id, owner(v));
  }

  const items: FeedItem[] = videos.data.map((v) => ({
    id: v.id,
    userId: v.user_id,
    storagePath: v.storage_path,
    videoUrl: v.video_url,
    username: v.profiles?.username ?? v.demo_username ?? "tolki",
    displayName: feedName(v.profiles?.display_name, v.profiles?.username ?? v.demo_username ?? "tolki"),
    verified: v.profiles?.is_verified ?? false,
    avatarPath: v.profiles?.avatar_path ?? null,
    caption: v.caption,
    views: v.views,
    likes: v.likes[0]?.count ?? 0,
    comments: v.comments[0]?.count ?? 0,
    saves: v.saves[0]?.count ?? 0,
    liked: liked.has(v.id),
    saved: saved.has(v.id),
    following: !!v.user_id && following.has(v.user_id),
    createdAt: v.created_at,
    soundId: v.sound_source_video_id ?? v.id,
    soundOwner: soundOwners.get(v.sound_source_video_id ?? v.id) ?? owner(v),
  }));
  if (filter.trending || filter.following || filter.mine || filter.saved || filter.id || filter.search || filter.creatorId || filter.sound) {
    return items;
  }

  // Weighted random ordering for For You: newer and engaging videos are more likely,
  // while every fetched video (including older uploads) remains eligible.
  const now = Date.now();
  return items
    .map((item) => {
      const raw = videos.data.find((video) => video.id === item.id);
      const ageDays = raw?.created_at
        ? Math.max(0, (now - new Date(raw.created_at).getTime()) / 86_400_000)
        : 365;
      const freshness = 1 + 2.5 * Math.exp(-ageDays / 21);
      const engagement = 1 + Math.log1p(item.likes * 2 + item.comments * 3);
      const weight = freshness * engagement;
      return { item, rank: -Math.log(Math.max(Math.random(), Number.EPSILON)) / weight };
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

export type ProfileStats = { following: number; followers: number; likes: number };

// Like, save and follow: the screen changes at once, then the saved result is read back.
export function useFeedActions(userId: string) {
  const qc = useQueryClient();
  const patch = (match: (f: FeedItem) => boolean, change: (f: FeedItem) => FeedItem) => {
    qc.setQueriesData<FeedItem[]>({ queryKey: ["feed"] }, (old) =>
      old?.map((f) => (match(f) ? change(f) : f)),
    );
  };
  const refresh = () => {
    for (const key of ["feed", "stats", "following"]) void qc.invalidateQueries({ queryKey: [key] });
  };

  const like = useMutation({
    mutationFn: async (item: FeedItem) => {
      const { error } = item.liked
        ? await supabase.from("likes").delete().eq("video_id", item.id).eq("user_id", userId)
        : await supabase.from("likes").insert({ video_id: item.id, user_id: userId });
      if (error) throw error;
    },
    onMutate: (item) => {
      patch(
        (f) => f.id === item.id,
        (f) => ({ ...f, liked: !item.liked, likes: f.likes + (item.liked ? -1 : 1) }),
      );
    },
    onSettled: refresh,
  });

  const save = useMutation({
    mutationFn: async (item: FeedItem) => {
      const { error } = item.saved
        ? await supabase.from("saves").delete().eq("video_id", item.id).eq("user_id", userId)
        : await supabase.from("saves").insert({ video_id: item.id, user_id: userId });
      if (error) throw error;
    },
    onMutate: (item) => {
      patch(
        (f) => f.id === item.id,
        (f) => ({ ...f, saved: !item.saved, saves: f.saves + (item.saved ? -1 : 1) }),
      );
    },
    onSettled: refresh,
  });

  const follow = useMutation({
    mutationFn: async (person: { userId: string; following: boolean }) => {
      const { error } = person.following
        ? await supabase
            .from("follows")
            .delete()
            .eq("follower_id", userId)
            .eq("following_id", person.userId)
        : await supabase
            .from("follows")
            .insert({ follower_id: userId, following_id: person.userId });
      if (error) throw error;
    },
    onMutate: (person) => {
      const delta = person.following ? -1 : 1;
      patch(
        (f) => f.userId === person.userId,
        (f) => ({ ...f, following: !person.following }),
      );
      qc.setQueryData<string[]>(["following", userId], (old) =>
        person.following ? old?.filter((id) => id !== person.userId) : old && [...old, person.userId],
      );
      // Keep the profile counters in step with the button right away.
      qc.setQueryData<ProfileStats>(["stats", person.userId], (old) =>
        old ? { ...old, followers: Math.max(0, old.followers + delta) } : old,
      );
      qc.setQueryData<ProfileStats>(["stats", userId], (old) =>
        old && person.userId !== userId
          ? { ...old, following: Math.max(0, old.following + delta) }
          : old,
      );
    },
    onSettled: refresh,
  });

  return { like, save, follow };
}

// The ids of the people this person follows.
export function useFollowing(userId: string) {
  return useQuery({
    queryKey: ["following", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("follows")
        .select("following_id")
        .eq("follower_id", userId);
      if (error) throw error;
      return data.map((f) => f.following_id);
    },
  });
}

// The people who follow this person, newest follower first.
export async function fetchFollowers(userId: string) {
  const { data, error } = await supabase
    .from("follows")
    .select(
      "follower_id, profiles!follows_follower_id_fkey(id, username, display_name, avatar_path, is_verified)",
    )
    .eq("following_id", userId)
    .order("created_at", { ascending: false })
    .order("follower_id")
    .limit(500);
  if (error) throw error;
  return data.map((row) => row.profiles);
}

// People whose name or username contains the text; everyone (first 30) when it is empty.
export async function searchPeople(text: string) {
  const term = text.replace(/[^\p{L}\p{N} .-]/gu, "").trim();
  let query = supabase.from("profiles").select("id, username, display_name, avatar_path, is_verified");
  if (term) query = query.or(`username.ilike."%${term}%",display_name.ilike."%${term}%"`);
  const { data, error } = await query.order("username").limit(30);
  if (error) throw error;
  return data;
}

export type InboxItem = {
  key: string;
  username: string;
  avatarPath: string | null;
  text: string;
  at: string;
  videoId: string | null;
};

// Activity from other people: new followers, and likes and comments on this person's videos.
export async function fetchInbox(userId: string): Promise<InboxItem[]> {
  const newest = { ascending: false } as const;
  const [follows, likes, comments] = await Promise.all([
    supabase
      .from("follows")
      .select("created_at, follower_id, profiles!follows_follower_id_fkey(username, avatar_path)")
      .eq("following_id", userId)
      .order("created_at", newest)
      .limit(30),
    supabase
      .from("likes")
      .select(
        "created_at, video_id, user_id, profiles!likes_user_id_fkey(username, avatar_path), videos!inner(user_id)",
      )
      .eq("videos.user_id", userId)
      .neq("user_id", userId)
      .order("created_at", newest)
      .limit(30),
    supabase
      .from("comments")
      .select(
        "id, created_at, video_id, body, profiles!comments_user_id_fkey(username, avatar_path), videos!inner(user_id)",
      )
      .eq("videos.user_id", userId)
      .neq("user_id", userId)
      .order("created_at", newest)
      .limit(30),
  ]);
  const failed = follows.error ?? likes.error ?? comments.error;
  if (failed) throw failed;
  const items: InboxItem[] = [
    ...(follows.data ?? []).map((f) => ({
      key: `follow-${f.follower_id}`,
      username: f.profiles.username,
      avatarPath: f.profiles.avatar_path,
      text: "started following you",
      at: f.created_at,
      videoId: null,
    })),
    ...(likes.data ?? []).map((l) => ({
      key: `like-${l.video_id}-${l.user_id}`,
      username: l.profiles.username,
      avatarPath: l.profiles.avatar_path,
      text: "liked your video",
      at: l.created_at,
      videoId: l.video_id,
    })),
    ...(comments.data ?? []).map((c) => ({
      key: `comment-${c.id}`,
      username: c.profiles.username,
      avatarPath: c.profiles.avatar_path,
      text: `commented: ${c.body}`,
      at: c.created_at,
      videoId: c.video_id,
    })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export function timeAgo(iso: string) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return `${Math.floor(seconds / 604800)}w`;
}

// Following, followers, and likes received across the person's videos.
export function useProfileStats(userId: string) {
  return useQuery({
    queryKey: ["stats", userId],
    queryFn: async (): Promise<ProfileStats> => {
      const count = { count: "exact", head: true } as const;
      const [following, followers, likes] = await Promise.all([
        supabase.from("follows").select("*", count).eq("follower_id", userId),
        supabase.from("follows").select("*", count).eq("following_id", userId),
        supabase
          .from("likes")
          .select("video_id, videos!inner(user_id)", count)
          .eq("videos.user_id", userId),
      ]);
      const failed = following.error ?? followers.error ?? likes.error;
      if (failed) throw failed;
      return {
        following: following.count ?? 0,
        followers: followers.count ?? 0,
        likes: likes.count ?? 0,
      };
    },
  });
}

const countFormatter = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const compact = (n: number) => countFormatter.format(n);
