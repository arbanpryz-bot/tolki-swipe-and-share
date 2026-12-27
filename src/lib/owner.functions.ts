import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOwnerOverview, moderateOwner, verifyOwnerCode } from "./owner.server";

function currentSessionId(claims: Record<string, unknown>) {
  return typeof claims["session_id"] === "string" ? claims["session_id"] : "";
}

export const enterOwnerMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().min(1).max(200) }).parse(d))
  .handler(({ data, context }) => verifyOwnerCode(context.userId, currentSessionId(context.claims), data.code));

export const loadOwnerOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => getOwnerOverview(context.userId, currentSessionId(context.claims)));

export const ownerModerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    action: z.enum(["verify", "ban", "remove-video"]),
    targetId: z.string().uuid(),
    value: z.boolean(),
  }).parse(d))
  .handler(({ data, context }) => moderateOwner(context.userId, currentSessionId(context.claims), data.action, data.targetId, data.value));
