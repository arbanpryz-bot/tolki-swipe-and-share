import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const db = supabaseAdmin;

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function verifyOwnerCode(userId: string, sessionId: string, code: string) {
  if (!sessionId) return { ok: false as const, error: "No active session" };
  const expected = process.env.OWNER_CODE;
  const { data: attempt } = await db.from("owner_login_attempts").select("failed_attempts,locked_until,updated_at").eq("user_id", userId).maybeSingle();
  if (attempt?.locked_until && new Date(attempt.locked_until).getTime() > Date.now()) {
    return { ok: false as const, error: "Too many attempts. Try again in 15 minutes." };
  }
  const attemptExpired = !!attempt?.updated_at && Date.now() - new Date(attempt.updated_at).getTime() > 15 * 60 * 1000;
  if (attemptExpired) await db.from("owner_login_attempts").delete().eq("user_id", userId);
  if (!expected || !code || !safeEqual(code, expected)) {
    const failed = (attemptExpired ? 0 : attempt?.failed_attempts ?? 0) + 1;
    await db.from("owner_login_attempts").upsert({ user_id: userId, failed_attempts: failed, locked_until: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    return { ok: false as const, error: failed >= 5 ? "Too many attempts. Try again in 15 minutes." : "Invalid owner code" };
  }
  await db.from("owner_login_attempts").delete().eq("user_id", userId);
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const { error } = await db.from("owner_sessions").upsert(
    { user_id: userId, session_id: sessionId, expires_at: expiresAt },
    { onConflict: "user_id" },
  );
  if (error) throw new Error("Could not start owner session");
  return { ok: true as const, expiresAt };
}

async function requireOwner(userId: string, sessionId: string) {
  const { data, error } = await db.from("owner_sessions")
    .select("expires_at").eq("user_id", userId).eq("session_id", sessionId).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error || !data) throw new Error("Owner access required");
}

export async function getOwnerOverview(userId: string, sessionId: string) {
  await requireOwner(userId, sessionId);
  const [profiles, videos] = await Promise.all([
    db.from("profiles").select("id,username,display_name,avatar_path,is_verified,is_banned,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("videos").select("id,user_id,caption,created_at,removed_at,profiles(username)").order("created_at", { ascending: false }).limit(200),
  ]);
  if (profiles.error) throw profiles.error;
  if (videos.error) throw videos.error;
  return { users: profiles.data ?? [], videos: videos.data ?? [] };
}

export async function moderateOwner(userId: string, sessionId: string, action: string, targetId: string, value: boolean) {
  await requireOwner(userId, sessionId);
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
