import type { SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";

export type CommentPermission = "everyone" | "followers" | "nobody";
export type VideoQuality = "auto" | "720p" | "480p";

export type Settings = {
  privateAccount: boolean;
  commentPermission: CommentPermission;
  allowDownloads: boolean;
  push: boolean;
  likes: boolean;
  comments: boolean;
  newFollowers: boolean;
  darkMode: boolean;
  dataSaver: boolean;
  videoQuality: VideoQuality;
};

export const SETTINGS_KEY = "tolki_settings";

export const DEFAULT_SETTINGS: Settings = {
  privateAccount: false,
  commentPermission: "everyone",
  allowDownloads: true,
  push: true,
  likes: true,
  comments: true,
  newFollowers: true,
  darkMode: true,
  dataSaver: false,
  videoQuality: "auto",
};

export const COMMENT_OPTIONS: CommentPermission[] = ["everyone", "followers", "nobody"];
export const QUALITY_OPTIONS: VideoQuality[] = ["auto", "720p", "480p"];

export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bool = (key: keyof Settings, fallback: boolean) =>
    typeof r[key] === "boolean" ? (r[key] as boolean) : fallback;
  return {
    privateAccount: bool("privateAccount", DEFAULT_SETTINGS.privateAccount),
    commentPermission: COMMENT_OPTIONS.includes(r["commentPermission"] as CommentPermission)
      ? (r["commentPermission"] as CommentPermission)
      : DEFAULT_SETTINGS.commentPermission,
    allowDownloads: bool("allowDownloads", DEFAULT_SETTINGS.allowDownloads),
    push: bool("push", DEFAULT_SETTINGS.push),
    likes: bool("likes", DEFAULT_SETTINGS.likes),
    comments: bool("comments", DEFAULT_SETTINGS.comments),
    newFollowers: bool("newFollowers", DEFAULT_SETTINGS.newFollowers),
    darkMode: bool("darkMode", DEFAULT_SETTINGS.darkMode),
    dataSaver: bool("dataSaver", DEFAULT_SETTINGS.dataSaver),
    videoQuality: QUALITY_OPTIONS.includes(r["videoQuality"] as VideoQuality)
      ? (r["videoQuality"] as VideoQuality)
      : DEFAULT_SETTINGS.videoQuality,
  };
}

export type PublicSettings = {
  allowDownloads: boolean;
  privateAccount: boolean;
  commentPermission: CommentPermission;
};

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  allowDownloads: true,
  privateAccount: false,
  commentPermission: "everyone",
};

// Fields added in drizzle/migrations/0004_profile_settings_downloads.sql are read
// and written through a loose client so the app still works until that SQL runs.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loose = supabase as unknown as SupabaseClient<any, "public", any>;

/** The signed-in user's settings, stored on their Supabase auth profile. */
export function useMySettings(userId: string) {
  return useQuery({
    queryKey: ["settings", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return normalizeSettings(data.user?.user_metadata?.[SETTINGS_KEY]);
    },
  });
}

/** Save one or more switches instantly; the cache flips first and rolls back on failure. */
export function useSaveSettings(userId: string) {
  const qc = useQueryClient();
  const apply = (next: Settings) => {
    qc.setQueryData<Settings>(["settings", userId], next);
  };
  return useMutation({
    mutationFn: async (next: Settings) => {
      const { error } = await supabase.auth.updateUser({ data: { [SETTINGS_KEY]: next } });
      if (error) throw error;
      // Best-effort mirror of the public switches onto the visible profile row.
      await loose
        .from("profiles")
        .update({
          private_account: next.privateAccount,
          allow_downloads: next.allowDownloads,
          comment_permission: next.commentPermission,
        })
        .eq("id", userId);
    },
    onMutate: (next) => {
      const previous = qc.getQueryData<Settings>(["settings", userId]) ?? DEFAULT_SETTINGS;
      apply(next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      if (context?.previous) apply(context.previous);
      toast.error("Could not save. Try again.");
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["publicSettings"] });
      toast.success("Saved");
    },
  });
}

/** Public switches of any creator, read from their profile row. */
export function usePublicSettings(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["publicSettings", userId],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async (): Promise<PublicSettings> => {
      if (!userId) return DEFAULT_PUBLIC_SETTINGS;
      const { data, error } = await loose
        .from("profiles")
        .select("allow_downloads, private_account, comment_permission")
        .eq("id", userId)
        .maybeSingle();
      if (error || !data) return DEFAULT_PUBLIC_SETTINGS;
      const row = data as Record<string, unknown>;
      return {
        allowDownloads:
          typeof row["allow_downloads"] === "boolean"
            ? row["allow_downloads"]
            : DEFAULT_PUBLIC_SETTINGS.allowDownloads,
        privateAccount:
          typeof row["private_account"] === "boolean"
            ? row["private_account"]
            : DEFAULT_PUBLIC_SETTINGS.privateAccount,
        commentPermission: COMMENT_OPTIONS.includes(row["comment_permission"] as CommentPermission)
          ? (row["comment_permission"] as CommentPermission)
          : DEFAULT_PUBLIC_SETTINGS.commentPermission,
      };
    },
  });
}

export type ProfileBadges = { verified: boolean };

/** Verified tick flag; false until the profile flag exists in the database. */
export function useProfileBadges(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["profileBadges", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<ProfileBadges> => {
      if (!userId) return { verified: false };
      const { data, error } = await loose
        .from("profiles")
        .select("verified")
        .eq("id", userId)
        .maybeSingle();
      if (error || !data) return { verified: false };
      return { verified: (data as Record<string, unknown>)["verified"] === true };
    },
  });
}

/** Count one successful download in the database (best-effort until migration 0004 runs). */
export async function recordDownload(videoId: string) {
  const { error } = await loose.rpc("increment_video_downloads", { p_video_id: videoId });
  if (error) console.warn("Download count not stored yet:", error.message);
}

/** Store a report in the reports table, falling back to the reporter's profile data. */
export async function submitReport(videoId: string, reason: string) {
  const { error } = await loose.from("reports").insert({ video_id: videoId, reason });
  if (!error) return;
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) throw userError ?? new Error("Not signed in");
  const existing = data.user.user_metadata?.["tolki_reports"];
  const list = Array.isArray(existing) ? existing.slice(-19) : [];
  const { error: metaError } = await supabase.auth.updateUser({
    data: { tolki_reports: [...list, { videoId, reason, at: new Date().toISOString() }] },
  });
  if (metaError) throw metaError;
}
