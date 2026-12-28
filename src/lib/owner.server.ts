import type { SupabaseClient } from "@supabase/supabase-js";

function supabaseErrorMessage(error: { message: string; code?: string; details?: string; hint?: string }) {
  return [
    error.message,
    error.code ? `code: ${error.code}` : null,
    error.details ? `details: ${error.details}` : null,
    error.hint ? `hint: ${error.hint}` : null,
  ].filter(Boolean).join(" — ");
}

// Uses the signed-in user's normal publishable key + JWT. RLS grants owner
// access only when auth.uid() belongs to the profile whose username is "arbanpryz".
export async function getOwnerOverview(db: SupabaseClient) {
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
  // The owner may verify or unverify their own profile. Self-ban and
  // self-deletion remain blocked as a safety protection.
  if (!targetId || (targetId === userId && (action === "ban" || action === "delete-user"))) {
    throw new Error("You cannot ban or delete your own owner account.");
  }

  if (action === "verify" || action === "ban") {
    // Direct table update; targetId is the selected user's profiles.id.
    const column = action === "verify" ? "is_verified" : "is_banned";
    const { data, error } = await db
      .from("profiles")
      .update({ [column]: value })
      .eq("id", targetId)
      .select("id");

    if (error) throw new Error(supabaseErrorMessage(error));
    if (!data || data.length === 0) {
      throw new Error("0 rows updated - policy blocked (or the selected profile ID does not exist).");
    }
  } else if (action === "remove-video") {
    const { error } = await db.from("videos").delete().eq("id", targetId);
    if (error) throw new Error(supabaseErrorMessage(error));
  } else if (action === "delete-user") {
    const { error } = await db.from("profiles").delete().eq("id", targetId);
    if (error) throw new Error(supabaseErrorMessage(error));
  } else {
    throw new Error("Unsupported moderation action");
  }

  return { ok: true as const };
}
