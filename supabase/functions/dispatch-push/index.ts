import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import webpush from "npm:web-push@3.6.7";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const expected = await secret("mauli_push_cron_token").catch(() => null);
  const provided = req.headers.get("x-mauli-cron-token");
  if (!expected || !provided || provided.length !== expected.length || !timingSafeEqual(provided, expected)) return new Response("Unauthorized", { status: 401 });
  try {
    const { data: queue, error: claimError } = await admin.rpc("claim_push_notifications", { p_limit: 100 });
    if (claimError) throw claimError;
    if (!queue?.length) return Response.json({ processed: 0, sent: 0 });
    const { publicKey, privateKey } = await vapid();
    webpush.setVapidDetails("mailto:matej.halan@gmail.com", publicKey, privateKey);
    let sent = 0;
    for (const item of queue ?? []) {
      const { data: subscriptions, error: subscriptionError } = await admin.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", item.recipient_user_id);
      if (subscriptionError) { await finish(item.id, 500); continue; }
      const outcomes: number[] = [];
      for (const sub of subscriptions ?? []) {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ title: "Mauli", body: "Máš nové upozornenie. Otvor aplikáciu Mauli.", route: `#/${safeRoute(item.route)}` }), { TTL: "3600", urgency: item.category === "event" ? "high" : "normal" });
          outcomes.push(201);
          await admin.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", sub.id);
        } catch (error) {
          const status = Number((error as { statusCode?: number }).statusCode ?? 500);
          outcomes.push(status);
          if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
      const result = outcomes.some((status) => status >= 200 && status < 300) ? 201 : outcomes[0] ?? 410;
      await finish(item.id, result);
      if (result >= 200 && result < 300) sent += 1;
    }
    return Response.json({ processed: queue?.length ?? 0, sent });
  } catch (error) {
    console.error("dispatch-push failed");
    return Response.json({ error: "Push dispatch failed" }, { status: 500 });
  }
});

function safeRoute(route: unknown) { return route === "board" || route === "calendar" || route === "shopping" ? route : ""; }
function timingSafeEqual(a: string, b: string) {
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function secret(name: string) {
  const { data, error } = await admin.rpc("push_service_secret", { p_name: name });
  if (error) throw error;
  return typeof data === "string" ? data : null;
}
async function vapid() {
  const publicKey = await secret("mauli_push_public_key");
  const privateKey = await secret("mauli_push_private_key");
  if (!publicKey || !privateKey) throw new Error("Push signing keys are unavailable.");
  return { publicKey, privateKey };
}
async function finish(id: string, status: number) {
  const { error } = await admin.rpc("finish_push_notification", { p_id: id, p_http_status: Math.min(32767, Math.max(100, status)) });
  if (error) console.error("finish push queue item", error);
}

