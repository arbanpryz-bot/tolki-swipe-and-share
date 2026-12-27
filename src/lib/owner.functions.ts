import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOwnerOverview, moderateOwner, verifyOwnerCode } from "./owner.server";

export const enterOwnerMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().min(1).max(200) }).parse(d))
  .handler(({ data, context }) => verifyOwnerCode(context.userId, data.code));

export const loadOwnerOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => getOwnerOverview(context.userId));

export const ownerModerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    action: z.enum(["verify", "ban", "remove-video"]),
    targetId: z.string().uuid(),
    value: z.boolean(),
  }).parse(d))
  .handler(({ data, context }) => moderateOwner(context.userId, data.action, data.targetId, data.value));
