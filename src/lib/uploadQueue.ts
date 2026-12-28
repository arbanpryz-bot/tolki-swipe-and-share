import { supabase } from "@/integrations/supabase/client";

export type UploadState = {
  id: string;
  file: File;
  preview: string;
  progress: number;
  status: "uploading" | "saving" | "success" | "failed";
  error?: string;
  payload: PostPayload;
  uploadedPath?: string;
  videoId?: string;
};
type PostPayload = {
  file: File;
  userId: string;
  caption: string;
  soundId?: string | null;
  filter: string;
  originalVolume: number;
  musicVolume: number;
  taggedUserIds: string[];
  hashtags: string[];
};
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
function logOptionalFailure(step: string, error: unknown) {
  console.error(`[TOLKI post] ${step} failed; video remains posted.`, error);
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
  try {
    let path = state.uploadedPath;

    // Keep the uploaded storage object when database saving needs a retry.
    // A retry resumes at 99% and never transfers the same file a second time.
    if (!path) {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your session expired. Sign in again.");
      const ext = (input.file.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
      path = `${input.userId}/${crypto.randomUUID()}.${ext}`;
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/videos/${path!.split("/").map(encodeURIComponent).join("/")}`);
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.setRequestHeader("apikey", import.meta.env.VITE_SUPABASE_ANON_KEY);
        xhr.setRequestHeader("Content-Type", input.file.type || "video/mp4");
        xhr.setRequestHeader("x-upsert", "false");
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) update({ progress: Math.min(99, Math.floor(event.loaded / event.total * 99)) });
        };
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(new Error(`Storage upload HTTP ${xhr.status}: ${xhr.responseText || xhr.statusText}`));
        xhr.onerror = () => reject(new Error("Network error while uploading video to Supabase Storage"));
        xhr.onabort = () => reject(new Error("Video upload was cancelled"));
        xhr.send(input.file);
      });
      update({ uploadedPath: path, status: "saving", progress: 99 });
    } else {
      update({ status: "saving", progress: 99, error: undefined });
    }

    // Insert only the stable, original video columns. Optional composer
    // metadata must never prevent the actual video from being published.
    let videoId = state.videoId;
    if (!videoId) {
      const { data: video, error } = await supabase.from("videos").insert({
        user_id: input.userId,
        storage_path: path,
        caption: input.caption,
      }).select("id").single();
      if (error) {
        console.error("[TOLKI post] videos insert failed", {
          message: error.message, code: error.code, details: error.details, hint: error.hint,
          storage_path: path, user_id: input.userId,
        });
        throw new Error(`Video uploaded, but saving the post failed: ${error.message} [${error.code ?? "no code"}]`);
      }
      videoId = video.id;
      update({ videoId });
    }

    // Save metadata independently. Any optional schema/RLS issue is logged
    // with its real Supabase error but does not turn a successful video into
    // a failed upload.
    const { error: metadataError } = await supabase.from("videos").update({
      sound_source_video_id: input.soundId ?? null,
      sound_name: input.soundId ? "Added sound" : null,
      filter_name: input.filter,
      original_volume: input.originalVolume,
      music_volume: input.musicVolume,
    }).eq("id", videoId);
    if (metadataError) logOptionalFailure("optional sound/filter/volume metadata", metadataError);

    if (input.taggedUserIds.length) {
      const { error } = await supabase.from("video_tags").upsert(
        input.taggedUserIds.map((taggedUserId) => ({ video_id: videoId, tagged_user_id: taggedUserId, tagged_by: input.userId })),
        { onConflict: "video_id,tagged_user_id", ignoreDuplicates: true },
      );
      if (error) logOptionalFailure("tagged users", error);
    }
    if (input.hashtags.length) {
      const { error } = await supabase.from("video_hashtags").upsert(
        input.hashtags.map((hashtag) => ({ video_id: videoId, hashtag })),
        { onConflict: "video_id,hashtag", ignoreDuplicates: true },
      );
      if (error) logOptionalFailure("hashtags", error);
    }

    update({ status: "success", progress: 100, error: undefined, videoId, uploadedPath: path });
    return videoId;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[TOLKI post] upload/save failed", error);
    update({ status: "failed", error: message });
    throw error;
  }
}
export async function retryPostUpload() {
  if (!state || state.status !== "failed") return;
  update({ status: "saving", progress: state.uploadedPath ? 99 : 0, error: undefined });
  return uploadCurrent(state.payload);
}
export function dismissUpload() {
  if (state) URL.revokeObjectURL(state.preview);
  state = null;
  emit();
}
