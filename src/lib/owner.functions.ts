import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOwnerOverview, moderateOwner } from "./owner.server";

// The owner link is checked by the page router only. Dashboard API requests
// use the app's existing authenticated Supabase session and need no owner code.
export const loadOwnerOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({}).parse(d))
  .handler(({ context }) => getOwnerOverview(context.supabase));

export const ownerModerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    action: z.enum(["verify", "ban", "remove-video"]),
    targetId: z.string().uuid(),
    value: z.boolean(),
  }).parse(d))
  .handler(({ data, context }) =>
    moderateOwner(context.supabase, context.userId, data.action, data.targetId, data.value)
  );
