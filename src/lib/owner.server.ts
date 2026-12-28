import type { SupabaseClient } from "@supabase/supabase-js";

// Uses the signed-in user's normal publishable key + JWT. RLS grants owner
// access only when auth.uid() belongs to the profile whose username is "arbanpryz".
export async function getOwnerOverview(db: SupabaseClient) {
  const [profiles, videos] = await Promise.all([
    db.from("profiles").select("id,username,display_name,avatar_path,is_verified,is_banned,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("videos").select("id,user_id,caption,created_at,removed_at").order("created_at", { ascending: false }).limit(200),
  ]);

  if (profiles.error) throw profiles.error;
  if (videos.error) throw videos.error;

  return { users: profiles.data ?? [], videos: videos.data ?? [] };
}

export async function moderateOwner(
  db: SupabaseClient,
  userId: string,
  action: string,
  targetId: string,
  value: boolean,
) {
  if (!targetId || targetId === userId) throw new Error("You cannot delete or moderate your own owner account.");

  if (action === "verify" || action === "ban") {
    const column = action === "verify" ? "is_verified" : "is_banned";
    const { error } = await db.from("profiles").update({ [column]: value }).eq("id", targetId);
    if (error) throw new Error(`${error.message}${error.code ? ` (code: ${error.code})` : ""}`);
  } else if (action === "remove-video") {
    const { error } = await db.from("videos").delete().eq("id", targetId);
    if (error) throw error;
  } else if (action === "delete-user") {
    const { error } = await db.from("profiles").delete().eq("id", targetId);
    if (error) throw error;
  } else {
    throw new Error("Unsupported moderation action");
  }

  return { ok: true as const };
}
