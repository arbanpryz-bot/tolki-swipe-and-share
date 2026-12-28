import { supabase } from "@/integrations/supabase/client";

export type UploadState = {
  id: string;
  file: File;
  preview: string;
  progress: number;
  status: "uploading" | "saving" | "success" | "failed";
  error?: string;
  payload: PostPayload;
};
type PostPayload = { file: File; userId: string; caption: string; soundId?: string | null; filter: string; originalVolume: number; musicVolume: number; taggedUserIds: string[]; hashtags: string[] };
let state: UploadState | null = null;
const listeners = new Set<() => void>();
function emit() { for (const listener of listeners) listener(); }
export function getUploadState() { return state; }
export function subscribeUpload(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function update(next: Partial<UploadState>) {
  if (!state) return;
  state = { ...state, ...next };
  emit();
}
export async function startPostUpload(input: PostPayload) {
  if (state?.status === "uploading" || state?.status === "saving") throw new Error("A post is already uploading");
  const id = crypto.randomUUID();
  const preview = URL.createObjectURL(input.file);
  state = { id, file: input.file, preview, progress: 0, status: "uploading", payload: input };
  emit();
  return uploadCurrent(input);
}
async function uploadCurrent(input: PostPayload) {
  if (!state) throw new Error("No upload to retry");
  const current = state;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error("Your session expired. Sign in again.");
    const ext = (input.file.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
    const path = `${input.userId}/${crypto.randomUUID()}.${ext}`;
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/videos/${path.split("/").map(encodeURIComponent).join("/")}`);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("apikey", import.meta.env.VITE_SUPABASE_ANON_KEY);
      xhr.setRequestHeader("Content-Type", input.file.type || "video/mp4");
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) update({ progress: Math.min(99, Math.floor(event.loaded / event.total * 100)) });
      };
      xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(xhr.responseText || `Upload failed (${xhr.status})`));
      xhr.onerror = () => reject(new Error("Network error while uploading"));
      xhr.onabort = () => reject(new Error("Upload cancelled"));
      xhr.send(input.file);
    });
    update({ status: "saving", progress: 99 });
    const { data: video, error } = await supabase.from("videos").insert({
      user_id: input.userId, storage_path: path, caption: input.caption,
      sound_source_video_id: input.soundId ?? null,
      sound_name: input.soundId ? "Added sound" : null,
      filter_name: input.filter,
      original_volume: input.originalVolume,
      music_volume: input.musicVolume,
    }).select("id").single();
    if (error) throw error;
    if (input.taggedUserIds.length) {
      const { error: tagError } = await supabase.from("video_tags").insert(input.taggedUserIds.map((userId) => ({ video_id: video.id, tagged_user_id: userId, tagged_by: input.userId })));
      if (tagError) throw tagError;
    }
    if (input.hashtags.length) {
      const { error: hashtagError } = await supabase.from("video_hashtags").insert(input.hashtags.map((tag) => ({ video_id: video.id, hashtag: tag })));
      if (hashtagError) throw hashtagError;
    }
    update({ status: "success", progress: 100 });
    return video.id;
  } catch (error) {
    update({ status: "failed", error: error instanceof Error ? error.message : "Upload failed" });
    throw error;
  }
}
export async function retryPostUpload() {
  if (!state || state.status !== "failed") return;
  update({ status: "uploading", progress: 0, error: undefined });
  return uploadCurrent(state.payload);
}
export function dismissUpload() {
  if (state) URL.revokeObjectURL(state.preview);
  state = null;
  emit();
}
