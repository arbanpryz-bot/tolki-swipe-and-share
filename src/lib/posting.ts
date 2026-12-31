// One post at a time is compressed and uploaded in the background, so the person
// can keep watching videos. Lives outside React so it survives page changes.
import { useSyncExternalStore } from "react";

import { supabase } from "@/integrations/supabase/client";
import { compressVideo } from "@/lib/compress";
import { uploadMedia } from "@/lib/data";

export type PostingState = {
  status: "idle" | "posting" | "posted" | "failed";
  /** 0 to 100 across compressing, uploading and saving. */
  percent: number;
};

type Prepared = { file: File; small: Promise<File>; fraction: number };
type Job = {
  userId: string;
  caption: string;
  soundId: string | null;
  prepared: Prepared;
  small: File | null;
  uploaded: number;
  path: string | null;
  onPosted: () => void;
};

/** Compressing is the first half of the ring, uploading the second; saving completes it. */
export const postingPercent = (compressed: number, uploaded: number) =>
  Math.min(98, Math.round(50 * compressed + 48 * uploaded));

let state: PostingState = { status: "idle", percent: 0 };
let prepared: Prepared | null = null;
let job: Job | null = null;
const listeners = new Set<() => void>();

function set(next: PostingState) {
  state = next;
  for (const listener of listeners) listener();
}

function report(p: Prepared) {
  if (job?.prepared === p && state.status === "posting") {
    set({ status: "posting", percent: postingPercent(p.fraction, job.uploaded) });
  }
}

/** Start shrinking the video as soon as it is chosen, so posting is quick. */
export function prepareVideo(file: File) {
  const p: Prepared = { file, small: Promise.resolve(file), fraction: 0 };
  p.small = compressVideo(file, (fraction) => {
    p.fraction = fraction;
    report(p);
  }).then((small) => {
    p.fraction = 1;
    report(p);
    return small;
  });
  prepared = p;
}

function sendWithProgress(url: string, headers: Record<string, string>, file: File, onProgress: (f: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Upload failed"));
    xhr.onabort = () => reject(new Error("Upload stopped"));
    xhr.send(file);
  });
}

async function upload(j: Job, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const path = `${j.userId}/${crypto.randomUUID()}.${ext}`;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  const key = String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "");
  if (token && base && key) {
    try {
      await sendWithProgress(
        `${base}/storage/v1/object/videos/${path}`,
        {
          authorization: `Bearer ${token}`,
          apikey: key,
          "content-type": file.type || "video/mp4",
          "x-upsert": "false",
        },
        file,
        (fraction) => {
          j.uploaded = fraction;
          report(j.prepared);
        },
      );
      return path;
    } catch {
      // Fall through to the plain upload below, which has no live percentage.
    }
  }
  return uploadMedia("videos", j.userId, file);
}

async function run(j: Job) {
  set({ status: "posting", percent: postingPercent(j.prepared.fraction, j.uploaded) });
  try {
    j.small ??= await j.prepared.small;
    j.path ??= await upload(j, j.small);
    j.uploaded = 1;
    report(j.prepared);
    const { error } = await supabase.from("videos").insert({
      user_id: j.userId,
      storage_path: j.path,
      caption: j.caption,
      ...(j.soundId ? { sound_source_video_id: j.soundId } : {}),
    });
    if (error) throw error;
    if (job !== j) return;
    job = null;
    set({ status: "posted", percent: 100 });
    j.onPosted();
  } catch {
    // The video, caption and anything already uploaded stay in `job` for a retry.
    if (job === j) set({ status: "failed", percent: state.percent });
  }
}

/** Post the chosen video in the background. False when nothing is chosen or a post is still going. */
export function startPost(input: {
  userId: string;
  caption: string;
  soundId: string | null;
  onPosted: () => void;
}): boolean {
  if (!prepared || state.status === "posting") return false;
  // A failed post that is being replaced leaves no file behind.
  if (job?.path) void supabase.storage.from("videos").remove([job.path]);
  job = { ...input, prepared, small: null, uploaded: 0, path: null };
  prepared = null;
  void run(job);
  return true;
}

/** Try a failed post again from the step that failed. */
export function retryPost() {
  if (job && state.status === "failed") void run(job);
}

/** Hide the "Posted" circle. */
export function clearPosted() {
  if (state.status === "posted") set({ status: "idle", percent: 0 });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function usePosting() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
