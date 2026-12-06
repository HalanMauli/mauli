import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import webpush from "npm:web-push@3.6.7";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowedOrigins = new Set(["https://halanmauli.github.io", "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"]);
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "https://halanmauli.github.io";
  const headers = { "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://halanmauli.github.io", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405, headers);
  try {
    const bearer = req.headers.get("authorization") ?? "";
    const token = bearer.replace(/^Bearer\s+/i, "");
    if (!token) return response({ error: "Authentication required" }, 401, headers);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "Invalid session" }, 401, headers);
    const userId = authData.user.id;
    const body = await req.json().catch(() => ({}));

    if (body.action === "public-key") {
      let publicKey = await secret("mauli_push_public_key");
      let privateKey = await secret("mauli_push_private_key");
      if (!publicKey || !privateKey) {
        const keys = webpush.generateVAPIDKeys();
        const { error } = await admin.rpc("store_push_vapid_keys", { p_public_key: keys.publicKey, p_private_key: keys.privateKey });
        if (error) throw error;
        publicKey = await secret("mauli_push_public_key");
        privateKey = await secret("mauli_push_private_key");
      }
      if (!publicKey || !privateKey) throw new Error("Push signing keys are unavailable.");
      return response({ publicKey }, 200, headers);
    }

    if (body.action === "test") {
      const subscriptionId = String(body.subscriptionId ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(subscriptionId)) return response({ error: "Invalid device" }, 400, headers);
      const { data: subscription, error: subError } = await admin.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("id", subscriptionId).eq("user_id", userId).maybeSingle();
      if (subError) throw subError;
      if (!subscription) return response({ error: "Device not found" }, 404, headers);
      const keys = await vapid();
      webpush.setVapidDetails("mailto:matej.halan@gmail.com", keys.publicKey, keys.privateKey);
      try {
        await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, JSON.stringify({ title: "Mauli", body: "Toto je skúšobné upozornenie.", route: "#/" }), { TTL: "60", urgency: "normal" });
      } catch (error) {
        const status = Number((error as { statusCode?: number }).statusCode ?? 0);
        if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", subscription.id).eq("user_id", userId);
        throw new Error(status === 404 || status === 410 ? "This device subscription expired. Enable notifications again." : "Push provider rejected the test notification.");
      }
      await admin.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", subscription.id).eq("user_id", userId);
      return response({ ok: true }, 200, headers);
    }
    return response({ error: "Unknown action" }, 400, headers);
  } catch (error) {
    console.error("push-api", error);
    return response({ error: error instanceof Error ? error.message : "Unexpected error" }, 400, headers);
  }
});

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
function response(data: unknown, status: number, headers: HeadersInit) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

