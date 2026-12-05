import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { eventDataSchema, withStoredAttendance } from "./event-model";
import { refreshTeams, selectParticipants, validateTeams } from "../../n8n/engine/matching";

const json = (value: unknown): NonNullable<Json> =>
  JSON.parse(JSON.stringify(value)) as NonNullable<Json>;

export const listEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("events")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data;
  });

export const saveEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid().optional(),
        data: eventDataSchema,
        archived: z.boolean().default(false),
        publish: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const canonical = withStoredAttendance({
      ...data.data,
      teams: refreshTeams(data.data.teams, data.data.participants, data.data.config),
    });
    const a = canonical.attendance;
    const accepted = selectParticipants(
      canonical.participants.filter((p) => a?.[p.id]?.status !== "cancelled"),
      canonical.config.capacity,
      canonical.overrides,
    ).accepted;
    // On event day only checked-in people may be in published teams.
    const eligible = a ? accepted.filter((p) => a[p.id]?.status === "checked_in") : accepted;
    if (data.publish) {
      const errors = validateTeams(canonical.teams, canonical.config, eligible);
      if (errors.length) throw new Error(errors.join(" "));
      if (!canonical.teams.length) throw new Error("Generate and approve teams before publishing.");
    }
    const payload = {
      name: canonical.config.eventName,
      data: json(canonical),
      archived: data.archived,
      updated_at: new Date().toISOString(),
      ...(data.publish ? { published_data: json(canonical) } : {}),
    };
    const result = data.id
      ? await context.supabase.from("events").update(payload).eq("id", data.id).select().single()
      : await context.supabase
          .from("events")
          .insert({ ...payload, owner_id: context.userId })
          .select()
          .single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const callAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        eventId: z.string().uuid(),
        action: z.enum([
          "registration",
          "classification",
          "optimisation",
          "attendance",
          "reoptimisation",
          "export",
          "luma",
          "notifications",
        ]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: event, error } = await context.supabase
      .from("events")
      .select("data")
      .eq("id", data.eventId)
      .single();
    if (error) throw new Error("Event not found.");
    const parsed = eventDataSchema.parse(event.data);
    const endpoint = parsed.integrations[data.action];
    if (!endpoint) throw new Error("No n8n webhook configured for this action.");
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".app.n8n.cloud") || url.port)
      throw new Error(
        "Use a secure n8n Cloud webhook URL. Self-hosted endpoints need a reviewed allowlist.",
      );
    const secret = process.env["N8N_WEBHOOK_SECRET"];
    if (!secret) throw new Error("The n8n webhook secret has not been configured.");
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Matchathon-Secret": secret },
      body: JSON.stringify({ eventId: data.eventId, action: data.action, event: parsed }),
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    if (!response.ok) throw new Error(`n8n returned an error (${response.status}).`);
    return { ok: true };
  });
