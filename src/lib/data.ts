import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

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

export function useProfile(userId: string) {
  return useQuery({
    queryKey: ["profile", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, bio, avatar_path")
        .eq("id", userId)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

export type FeedItem = {
  id: string;
  userId: string | null;
  storagePath: string | null;
  videoUrl: string | null;
  username: string;
  avatarPath: string | null;
  caption: string;
  likes: number;
  comments: number;
  liked: boolean;
  following: boolean;
};

const VIDEO_COLUMNS =
  "id, user_id, storage_path, video_url, demo_username, caption, created_at, profiles!videos_user_id_fkey(username, avatar_path), likes(count), comments(count)";

// Real videos first (newest first), then the demo videos.
export async function fetchFeed(userId: string, onlyMine = false): Promise<FeedItem[]> {
  let query = supabase
    .from("videos")
    .select(VIDEO_COLUMNS)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(60);
  if (onlyMine) query = query.eq("user_id", userId);
  const [videos, mine, follows] = await Promise.all([
    query,
    supabase.from("likes").select("video_id").eq("user_id", userId),
    supabase.from("follows").select("following_id").eq("follower_id", userId),
  ]);
  if (videos.error) throw videos.error;
  const liked = new Set((mine.data ?? []).map((l) => l.video_id));
  const following = new Set((follows.data ?? []).map((f) => f.following_id));
  const items = videos.data.map((v) => ({
    id: v.id,
    userId: v.user_id,
    storagePath: v.storage_path,
    videoUrl: v.video_url,
    username: v.profiles?.username ?? v.demo_username ?? "tolki",
    avatarPath: v.profiles?.avatar_path ?? null,
    caption: v.caption,
    likes: v.likes[0]?.count ?? 0,
    comments: v.comments[0]?.count ?? 0,
    liked: liked.has(v.id),
    following: !!v.user_id && following.has(v.user_id),
  }));
  return [...items.filter((i) => i.userId), ...items.filter((i) => !i.userId)];
}

// Following, followers, and likes received across the person's videos.
export function useProfileStats(userId: string) {
  return useQuery({
    queryKey: ["stats", userId],
    queryFn: async () => {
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

export const compact = (n: number) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
