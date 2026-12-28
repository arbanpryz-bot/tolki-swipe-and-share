import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Owner dashboard must read across all users and videos. The normal signed-in
// client is restricted by Supabase Row Level Security, so use the existing
// server-only admin client here. Never import this module into browser code.
const db = supabaseAdmin;

export async function getOwnerOverview() {
  const [profiles, videos] = await Promise.all([
    db.from("profiles").select("id,username,display_name,avatar_path,is_verified,is_banned,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("videos").select("id,user_id,caption,created_at,removed_at,profiles(username)").order("created_at", { ascending: false }).limit(200),
  ]);

  if (profiles.error) {
    console.error("[Owner dashboard] profiles query failed", profiles.error);
    throw profiles.error;
  }
  if (videos.error) {
    console.error("[Owner dashboard] videos query failed", videos.error);
    throw videos.error;
  }

  return { users: profiles.data ?? [], videos: videos.data ?? [] };
}

export async function moderateOwner(userId: string, action: string, targetId: string, value: boolean) {
  if (!targetId || targetId === userId) throw new Error("Invalid moderation target");

  if (action === "verify") {
    const { error } = await db.from("profiles").update({ is_verified: value }).eq("id", targetId);
    if (error) throw error;
  } else if (action === "ban") {
    if (value) {
      const { error } = await db.from("profiles").update({ is_banned: true }).eq("id", targetId);
      if (error) throw error;
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
      if (authError) throw authError;
    } else {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
      if (authError) throw authError;
      const { error } = await db.from("profiles").update({ is_banned: false }).eq("id", targetId);
      if (error) throw error;
    }
  } else if (action === "remove-video") {
    const { error } = await db.from("videos")
      .update({ removed_at: value ? new Date().toISOString() : null }).eq("id", targetId);
    if (error) throw error;
  } else {
    throw new Error("Unsupported moderation action");
  }

  return { ok: true as const };
}
