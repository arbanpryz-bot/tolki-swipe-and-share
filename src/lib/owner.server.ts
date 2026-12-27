import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const db = supabaseAdmin as any;

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function verifyOwnerCode(userId: string, code: string) {
  const expected = process.env.OWNER_CODE;
  if (!expected || !code || !safeEqual(code, expected)) {
    return { ok: false as const, error: "Invalid owner code" };
  }
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from("owner_sessions").upsert(
    { user_id: userId, expires_at: expiresAt },
    { onConflict: "user_id" },
  );
  if (error) throw new Error("Could not start owner session");
  return { ok: true as const, expiresAt };
}

async function requireOwner(userId: string) {
  const { data, error } = await db.from("owner_sessions")
    .select("expires_at").eq("user_id", userId).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error || !data) throw new Error("Owner access required");
}

export async function getOwnerOverview(userId: string) {
  await requireOwner(userId);
  const [profiles, videos] = await Promise.all([
    db.from("profiles").select("id,username,display_name,avatar_path,is_verified,is_banned,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("videos").select("id,user_id,caption,created_at,removed_at,profiles(username)").order("created_at", { ascending: false }).limit(200),
  ]);
  if (profiles.error) throw profiles.error;
  if (videos.error) throw videos.error;
  return { users: profiles.data ?? [], videos: videos.data ?? [] };
}

export async function moderateOwner(userId: string, action: string, targetId: string, value: boolean) {
  await requireOwner(userId);
  if (!targetId || targetId === userId) throw new Error("Invalid moderation target");
  if (action === "verify") {
    const { error } = await db.from("profiles").update({ is_verified: value }).eq("id", targetId);
    if (error) throw error;
  } else if (action === "ban") {
    const { error } = await db.from("profiles").update({ is_banned: value }).eq("id", targetId);
    if (error) throw error;
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(targetId, {
      ban_duration: value ? "876000h" : "none",
    });
    if (authError) throw authError;
  } else if (action === "remove-video") {
    const { error } = await db.from("videos")
      .update({ removed_at: value ? new Date().toISOString() : null }).eq("id", targetId);
    if (error) throw error;
  } else {
    throw new Error("Unsupported moderation action");
  }
  return { ok: true as const };
}
