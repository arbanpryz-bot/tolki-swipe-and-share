import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Use the same authenticated Supabase client as the rest of the app.
// This avoids requiring a separate service-role key for the owner dashboard.
type OwnerDb = SupabaseClient<Database>;

export async function getOwnerOverview(db: OwnerDb) {
  const [profiles, videos] = await Promise.all([
    db.from("profiles").select("id,username,display_name,avatar_path,is_verified,is_banned,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("videos").select("id,user_id,caption,created_at,removed_at,profiles(username)").order("created_at", { ascending: false }).limit(200),
  ]);
  if (profiles.error) throw profiles.error;
  if (videos.error) throw videos.error;
  return { users: profiles.data ?? [], videos: videos.data ?? [] };
}

export async function moderateOwner(db: OwnerDb, userId: string, action: string, targetId: string, value: boolean) {
  if (!targetId || targetId === userId) throw new Error("Invalid moderation target");

  if (action === "verify") {
    const { error } = await db.from("profiles").update({ is_verified: value }).eq("id", targetId);
    if (error) throw error;
  } else if (action === "ban") {
    // The app checks profiles.is_banned during authenticated requests.
    // No separate Supabase Auth admin/service-role operation is required.
    const { error } = await db.from("profiles").update({ is_banned: value }).eq("id", targetId);
    if (error) throw error;
  } else if (action === "remove-video") {
    const { error } = await db.from("videos")
      .update({ removed_at: value ? new Date().toISOString() : null }).eq("id", targetId);
    if (error) throw error;
  } else {
    throw new Error("Unsupported moderation action");
  }
  return { ok: true as const };
}
