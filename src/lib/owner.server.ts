import type { SupabaseClient } from "@supabase/supabase-js";

function supabaseErrorMessage(error: { message: string; code?: string; details?: string; hint?: string }) {
  return [
    error.message,
    error.code ? `code: ${error.code}` : null,
    error.details ? `details: ${error.details}` : null,
    error.hint ? `hint: ${error.hint}` : null,
  ].filter(Boolean).join(" — ");
}

async function assertOwner(db: SupabaseClient, userId: string) {
  const { data, error } = await db.from("profiles").select("username").eq("id", userId).maybeSingle();
  if (error) throw new Error(supabaseErrorMessage(error));
  if (data?.username?.toLowerCase() !== "arbanpryz") {
    throw new Error("Forbidden: Owner Mode is available only to @arbanpryz.");
  }
}

export async function getOwnerOverview(db: SupabaseClient, userId: string) {
  await assertOwner(db, userId);
  const [profiles, videos] = await Promise.all([
    db.from("profiles").select("id,username,display_name,avatar_path,is_verified,is_banned,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("videos").select("id,user_id,caption,created_at,removed_at").order("created_at", { ascending: false }).limit(200),
  ]);
  if (profiles.error) throw new Error(supabaseErrorMessage(profiles.error));
  if (videos.error) throw new Error(supabaseErrorMessage(videos.error));
  return { users: profiles.data ?? [], videos: videos.data ?? [] };
}

export async function moderateOwner(
  db: SupabaseClient,
  userId: string,
  action: string,
  targetId: string,
  value: boolean,
) {
  await assertOwner(db, userId);
  if (!targetId || (targetId === userId && (action === "ban" || action === "delete-user"))) {
    throw new Error("You cannot ban or delete your own owner account.");
  }

  if (action === "verify" || action === "ban") {
    const column = action === "verify" ? "is_verified" : "is_banned";
    const { data, error } = await db.from("profiles").update({ [column]: value }).eq("id", targetId).select("id");
    if (error) throw new Error(supabaseErrorMessage(error));
    if (!data?.length) throw new Error("No profile was updated. Check owner permissions and the selected profile.");
  } else if (action === "remove-video") {
    // Soft remove so the existing video can be restored without losing its data.
    const { data, error } = await db.from("videos")
      .update({ removed_at: value ? new Date().toISOString() : null })
      .eq("id", targetId).select("id");
    if (error) throw new Error(supabaseErrorMessage(error));
    if (!data?.length) throw new Error("No video was updated. Check owner permissions and the selected video.");
  } else if (action === "delete-user") {
    throw new Error("Permanent user deletion is disabled to protect existing account data.");
  } else {
    throw new Error("Unsupported moderation action");
  }
  return { ok: true as const };
}
