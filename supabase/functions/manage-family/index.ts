import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const appUrl = "https://halanmauli.github.io/mauli/";
const modules = ["dashboard", "finance_expenses", "finance_income", "savings", "properties", "consumption", "inventory", "shopping", "calendar", "tasks", "equipment", "vehicles", "garden", "recipes", "documents", "family_settings", "family_members", "permission_groups"] as const;
type Operation = "read" | "create" | "update" | "delete";
const systemActions = new Set(["system-overview", "system-add-admin", "system-remove-admin", "system-remove-member", "system-delete-family"]);
const allowedOrigins = new Set(["https://halanmauli.github.io", "http://localhost:5173", "http://127.0.0.1:5173"]);

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "https://halanmauli.github.io";
  const headers = { "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://halanmauli.github.io", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405, headers);
  try {
    const bearer = req.headers.get("authorization") ?? "";
    const token = bearer.replace(/^Bearer\s+/i, "");
    if (!token || !serviceKey) return response({ error: "Authentication required" }, 401, headers);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "Invalid session" }, 401, headers);
    const actorId = authData.user.id;
    const body = await req.json();
    const familyId = String(body.familyId ?? "");
    const action = String(body.action ?? "");
    if (!systemActions.has(action) && !/^[0-9a-f-]{36}$/i.test(familyId)) return response({ error: "Invalid family" }, 400, headers);

    const requirePermission = async (moduleKey: string, operation: Operation) => {
      if (!modules.includes(moduleKey as typeof modules[number])) throw new Error("Invalid permission module");
      const { data: member, error: memberError } = await admin.from("family_members").select("id").eq("family_id", familyId).eq("user_id", actorId).eq("status", "active").maybeSingle();
      if (memberError || !member) throw new Error("You are not an active family member");
      const { data: assignments, error: assignmentError } = await admin.from("member_permission_groups").select("group_id").eq("family_id", familyId).eq("member_id", member.id);
      if (assignmentError) throw assignmentError;
      const ids = (assignments ?? []).map((item) => item.group_id);
      if (!ids.length) throw new Error("Permission denied");
      const { data: grant, error: grantError } = await admin.from("permission_group_rules").select("group_id").eq("family_id", familyId).eq("module_key", moduleKey).eq("operation", operation).in("group_id", ids).limit(1).maybeSingle();
      if (grantError || !grant) throw new Error("Permission denied");
      return member.id;
    };

    if (systemActions.has(action)) {
      const { data: isSystemAdmin, error: systemAdminError } = await admin.rpc("mauli_admin_verify", { p_user_id: actorId });
      if (systemAdminError || !isSystemAdmin) return response({ error: "Táto časť je dostupná iba systémovému správcovi Mauli." }, 403, headers);

      if (action === "system-overview") return response(await systemOverview(admin), 200, headers);

      if (action === "system-add-admin") {
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response({ error: "Zadaj platný e-mail už existujúceho účtu." }, 400, headers);
        const user = await findAuthUserByEmail(admin, email);
        if (!user) return response({ error: "Účet s týmto e-mailom ešte nie je zaregistrovaný v Mauli." }, 404, headers);
        if (!user.email_confirmed_at) return response({ error: "Najprv musí potvrdiť svoj e-mail." }, 400, headers);
        const { error } = await admin.rpc("mauli_admin_add", { p_user_id: user.id });
        if (error) throw error;
        return response({ ok: true, email }, 200, headers);
      }

      if (action === "system-remove-admin") {
        const userId = String(body.userId ?? "");
        if (!/^[0-9a-f-]{36}$/i.test(userId)) return response({ error: "Neplatný systémový správca." }, 400, headers);
        const { error } = await admin.rpc("mauli_admin_remove", { p_user_id: userId });
        if (error) throw error;
        return response({ ok: true }, 200, headers);
      }

      if (action === "system-remove-member") {
        const targetId = String(body.memberId ?? "");
        const targetFamilyId = String(body.familyId ?? "");
        if (!/^[0-9a-f-]{36}$/i.test(targetId) || !/^[0-9a-f-]{36}$/i.test(targetFamilyId)) return response({ error: "Neplatná rodina alebo člen." }, 400, headers);
        const { data: target, error: lookupError } = await admin.from("family_members").select("id,status").eq("family_id", targetFamilyId).eq("id", targetId).maybeSingle();
        if (lookupError) throw lookupError;
        if (!target) return response({ error: "Člen sa v tejto rodine nenašiel." }, 404, headers);
        if (target.status === "revoked") return response({ ok: true }, 200, headers);
        const { error } = await admin.from("family_members").update({ status: "revoked" }).eq("family_id", targetFamilyId).eq("id", targetId);
        if (error) throw error;
        return response({ ok: true }, 200, headers);
      }

      if (action === "system-delete-family") {
        const targetFamilyId = String(body.familyId ?? "");
        if (!/^[0-9a-f-]{36}$/i.test(targetFamilyId)) return response({ error: "Neplatná rodina." }, 400, headers);
        const { data: removed, error } = await admin.from("families").delete().eq("id", targetFamilyId).select("id").maybeSingle();
        if (error) throw error;
        if (!removed) return response({ error: "Rodina sa nenašla alebo už bola odstránená." }, 404, headers);
        return response({ ok: true }, 200, headers);
      }
    }

    if (action === "list") {
      await requirePermission("family_members", "read");
      await requirePermission("permission_groups", "read");
      await seedDefaultRoles(admin, familyId);
      const [{ data: members, error: membersError }, { data: groups, error: groupsError }, { data: rules, error: rulesError }, { data: assignments, error: assignmentsError }] = await Promise.all([
        admin.from("family_members").select("id,user_id,status,joined_at").eq("family_id", familyId).order("joined_at"),
        admin.from("permission_groups").select("id,name,is_system").eq("family_id", familyId).order("name"),
        admin.from("permission_group_rules").select("group_id,module_key,operation").eq("family_id", familyId),
        admin.from("member_permission_groups").select("member_id,group_id").eq("family_id", familyId),
      ]);
      if (membersError || groupsError || rulesError || assignmentsError) throw membersError ?? groupsError ?? rulesError ?? assignmentsError;
      const enriched = await Promise.all((members ?? []).map(async (member) => {
        const { data } = await admin.auth.admin.getUserById(member.user_id);
        return { id: member.id, status: member.status, joinedAt: member.joined_at, email: data.user?.email ?? "Neznámy účet", roles: (assignments ?? []).filter((item) => item.member_id === member.id).map((item) => item.group_id) };
      }));
      return response({ members: enriched, groups: groups ?? [], rules: rules ?? [] }, 200, headers);
    }

    if (action === "invite-app") {
      await requirePermission("family_members", "create");
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response({ error: "Zadaj platnú e-mailovú adresu." }, 400, headers);
      const redirectTo = appUrl;
      let invitation = await admin.auth.admin.generateLink({ type: "invite", email, options: { redirectTo } });
      if (invitation.error) {
        const existingUsers = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existing = existingUsers.data.users.find((user) => user.email?.toLowerCase() === email);
        if (!existing) throw new Error(invitation.error.message);
        invitation = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: appUrl } });
      }
      if (invitation.error || !invitation.data.user || !invitation.data.properties?.action_link) throw new Error(invitation.error?.message ?? "Pozvánku do aplikácie sa nepodarilo vytvoriť.");
      return response({ actionLink: invitation.data.properties.action_link, email, appOnly: true }, 200, headers);
    }

    if (action === "invite") {
      const memberId = await requirePermission("family_members", "create");
      await requirePermission("permission_groups", "read");
      const groupId = String(body.groupId ?? "");
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response({ error: "Zadaj platnú e-mailovú adresu." }, 400, headers);
      const { data: group, error: groupError } = await admin.from("permission_groups").select("id,is_system").eq("family_id", familyId).eq("id", groupId).maybeSingle();
      if (groupError || !group || group.is_system) throw new Error("Vyber existujúcu nepriviligovanú rolu.");
      const redirectTo = appUrl;
      let invitation = await admin.auth.admin.generateLink({ type: "invite", email, options: { redirectTo } });
      if (invitation.error) {
        const existingUsers = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existing = existingUsers.data.users.find((user) => user.email?.toLowerCase() === email);
        if (!existing) throw new Error(invitation.error.message);
        invitation = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo } });
      }
      if (invitation.error || !invitation.data.user || !invitation.data.properties?.action_link) throw new Error(invitation.error?.message ?? "Pozvánku sa nepodarilo vytvoriť.");
      const { data: currentMember, error: currentMemberError } = await admin.from("family_members").select("id,status").eq("family_id", familyId).eq("user_id", invitation.data.user.id).maybeSingle();
      if (currentMemberError) throw currentMemberError;
      if (currentMember?.status === "active") throw new Error("Tento účet je už členom tejto rodiny. Zmeň jeho rolu v správe členov.");
      const { data: newMember, error: memberError } = await admin.from("family_members").upsert({ family_id: familyId, user_id: invitation.data.user.id, status: "active" }, { onConflict: "family_id,user_id" }).select("id").single();
      if (memberError) throw memberError;
      const { error: clearError } = await admin.from("member_permission_groups").delete().eq("family_id", familyId).eq("member_id", newMember.id);
      if (clearError) throw clearError;
      const { error: assignError } = await admin.from("member_permission_groups").insert({ family_id: familyId, member_id: newMember.id, group_id: groupId });
      if (assignError) throw assignError;
      return response({ actionLink: invitation.data.properties.action_link, email, invitedBy: memberId }, 200, headers);
    }

    if (action === "create-role") {
      await requirePermission("permission_groups", "create");
      const name = String(body.name ?? "").trim();
      const permissions = Array.isArray(body.permissions) ? body.permissions as { module_key: string; operation: Operation }[] : [];
      if (!name || name.length > 80) return response({ error: "Názov roly musí mať 1 až 80 znakov." }, 400, headers);
      const clean = [...new Map(permissions.filter((item) => modules.includes(item.module_key as typeof modules[number]) && ["read", "create", "update", "delete"].includes(item.operation)).map((item) => [`${item.module_key}:${item.operation}`, item])).values()];
      const { data: group, error: groupError } = await admin.from("permission_groups").insert({ family_id: familyId, name, is_system: false }).select("id,name,is_system").single();
      if (groupError) throw groupError;
      if (clean.length) { const { error } = await admin.from("permission_group_rules").insert(clean.map((item) => ({ family_id: familyId, group_id: group.id, ...item }))); if (error) throw error; }
      return response({ group }, 200, headers);
    }

    if (action === "edit-role") {
      await requirePermission("permission_groups", "update");
      const groupId = String(body.groupId ?? "");
      const name = String(body.name ?? "").trim();
      const permissions = cleanPermissions(body.permissions);
      if (!name || name.length > 80) return response({ error: "Názov roly musí mať 1 až 80 znakov." }, 400, headers);
      const { data: group, error: groupError } = await admin.from("permission_groups").select("id,is_system").eq("family_id", familyId).eq("id", groupId).maybeSingle();
      if (groupError || !group || group.is_system) throw new Error("Systémovú rolu Správca (majiteľ) nemožno upraviť.");
      const { error: updateError } = await admin.from("permission_groups").update({ name }).eq("family_id", familyId).eq("id", groupId);
      if (updateError) throw updateError;
      const { error: clearError } = await admin.from("permission_group_rules").delete().eq("family_id", familyId).eq("group_id", groupId);
      if (clearError) throw clearError;
      if (permissions.length) {
        const { error } = await admin.from("permission_group_rules").insert(permissions.map((item) => ({ family_id: familyId, group_id: groupId, ...item })));
        if (error) throw error;
      }
      return response({ ok: true }, 200, headers);
    }

    if (action === "delete-role") {
      await requirePermission("permission_groups", "delete");
      const groupId = String(body.groupId ?? "");
      const { data: group, error: groupError } = await admin.from("permission_groups").select("id,is_system").eq("family_id", familyId).eq("id", groupId).maybeSingle();
      if (groupError || !group || group.is_system) throw new Error("Systémovú rolu Správca (majiteľ) nemožno vymazať.");
      const { count, error: assignmentError } = await admin.from("member_permission_groups").select("member_id", { count: "exact", head: true }).eq("family_id", familyId).eq("group_id", groupId);
      if (assignmentError) throw assignmentError;
      if (count) throw new Error("Pred vymazaním najprv priraď členov k inej role.");
      const { error } = await admin.from("permission_groups").delete().eq("family_id", familyId).eq("id", groupId);
      if (error) throw error;
      return response({ ok: true }, 200, headers);
    }

    if (action === "set-role") {
      await requirePermission("family_members", "update");
      await requirePermission("permission_groups", "update");
      const targetId = String(body.memberId ?? ""); const groupId = String(body.groupId ?? "");
      const [{ data: target, error: targetError }, { data: group, error: groupError }] = await Promise.all([
        admin.from("family_members").select("id,user_id").eq("family_id", familyId).eq("id", targetId).eq("status", "active").maybeSingle(),
        admin.from("permission_groups").select("id,is_system").eq("family_id", familyId).eq("id", groupId).maybeSingle(),
      ]);
      if (targetError || groupError || !target || !group || group.is_system) throw new Error("Člena ani systémovú rolu nemožno takto upraviť.");
      const { data: current, error: currentError } = await admin.from("member_permission_groups").select("group_id").eq("family_id", familyId).eq("member_id", targetId);
      if (currentError) throw currentError;
      const currentGroups = await admin.from("permission_groups").select("id,is_system").eq("family_id", familyId).in("id", (current ?? []).map((item) => item.group_id));
      if (currentGroups.data?.some((item) => item.is_system)) throw new Error("Vlastníka nemožno preradiť.");
      const { error: clearError } = await admin.from("member_permission_groups").delete().eq("family_id", familyId).eq("member_id", targetId);
      if (clearError) throw clearError;
      const { error } = await admin.from("member_permission_groups").insert({ family_id: familyId, member_id: targetId, group_id: groupId });
      if (error) throw error;
      return response({ ok: true }, 200, headers);
    }

    if (action === "revoke") {
      await requirePermission("family_members", "delete");
      const targetId = String(body.memberId ?? "");
      const { data: target, error } = await admin.from("family_members").select("id,user_id").eq("family_id", familyId).eq("id", targetId).eq("status", "active").maybeSingle();
      if (error || !target || target.user_id === actorId) throw new Error("Tento účet nemožno odobrať.");
      const assignments = await admin.from("member_permission_groups").select("group_id").eq("family_id", familyId).eq("member_id", targetId);
      const groups = await admin.from("permission_groups").select("id,is_system").eq("family_id", familyId).in("id", (assignments.data ?? []).map((item) => item.group_id));
      if (groups.data?.some((item) => item.is_system)) throw new Error("Vlastníka nemožno odobrať.");
      const { error: revokeError } = await admin.from("family_members").update({ status: "revoked" }).eq("family_id", familyId).eq("id", targetId);
      if (revokeError) throw revokeError;
      return response({ ok: true }, 200, headers);
    }
    return response({ error: "Neznáma akcia." }, 400, headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Nastala neočakávaná chyba.";
    const denied = /permission|active family member|vlastní|systémovú|nemožno/i.test(message);
    return response({ error: message }, denied ? 403 : 400, headers);
  }
});

function response(data: unknown, status: number, headers: HeadersInit) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

async function findAuthUserByEmail(admin: ReturnType<typeof createClient>, email: string) {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 1000) return null;
  }
  return null;
}

async function systemOverview(admin: ReturnType<typeof createClient>) {
  const [familyResult, adminResult] = await Promise.all([
    admin.from("families").select("id,name,created_by,created_at").order("created_at", { ascending: false }),
    admin.rpc("mauli_admin_list"),
  ]);
  if (familyResult.error) throw familyResult.error;
  if (adminResult.error) throw adminResult.error;

  const familyRows = familyResult.data ?? [];
  const familyIds = familyRows.map((family) => family.id);
  const memberResult = familyIds.length
    ? await admin.from("family_members").select("id,family_id,user_id,status,joined_at").in("family_id", familyIds).order("joined_at")
    : { data: [], error: null };
  if (memberResult.error) throw memberResult.error;
  const memberRows = memberResult.data ?? [];
  const userIds = [...new Set([...familyRows.map((family) => family.created_by), ...memberRows.map((member) => member.user_id)])];
  const profileResult = userIds.length
    ? await admin.from("profiles").select("user_id,display_name").in("user_id", userIds)
    : { data: [], error: null };
  if (profileResult.error) throw profileResult.error;
  const profiles = new Map((profileResult.data ?? []).map((profile) => [profile.user_id, profile.display_name]));
  const authResults = await Promise.all(userIds.map((id) => admin.auth.admin.getUserById(id)));
  const users = new Map(userIds.map((id, index) => [id, authResults[index].data.user]));
  const membersByFamily = new Map<string, typeof memberRows>();
  for (const member of memberRows) membersByFamily.set(member.family_id, [...(membersByFamily.get(member.family_id) ?? []), member]);

  return {
    admins: adminResult.data ?? [],
    families: familyRows.map((family) => ({
      id: family.id,
      name: family.name,
      createdAt: family.created_at,
      creatorEmail: users.get(family.created_by)?.email ?? "Neznámy účet",
      members: (membersByFamily.get(family.id) ?? []).map((member) => ({
        id: member.id,
        email: users.get(member.user_id)?.email ?? "Neznámy účet",
        displayName: profiles.get(member.user_id) || users.get(member.user_id)?.user_metadata?.full_name || null,
        status: member.status,
        joinedAt: member.joined_at,
      })),
    })),
  };
}

function cleanPermissions(value: unknown): { module_key: string; operation: Operation }[] {
  const permissions = Array.isArray(value) ? value as { module_key: string; operation: Operation }[] : [];
  return [...new Map(permissions.filter((item) => modules.includes(item.module_key as typeof modules[number]) && ["read", "create", "update", "delete"].includes(item.operation)).map((item) => [`${item.module_key}:${item.operation}`, item])).values()];
}

async function seedDefaultRoles(admin: ReturnType<typeof createClient>, familyId: string) {
  const allModules = [...modules];
  const childModules = allModules.filter((key) => !["finance_expenses", "finance_income", "savings", "family_settings", "family_members", "permission_groups"].includes(key));
  const presets = [
    { name: "Správca", modules: allModules, operations: ["read", "create", "update", "delete"] as Operation[] },
    { name: "Dieťa", modules: childModules, operations: ["read", "create", "update", "delete"] as Operation[] },
    { name: "Len prezeranie", modules: allModules, operations: ["read"] as Operation[] },
  ];
  for (const preset of presets) {
    const { data: existing, error: lookupError } = await admin.from("permission_groups").select("id").eq("family_id", familyId).eq("name", preset.name).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) continue;
    const { data: group, error: createError } = await admin.from("permission_groups").insert({ family_id: familyId, name: preset.name, is_system: false }).select("id").single();
    if (createError) {
      if (createError.code === "23505") continue;
      throw createError;
    }
    const rules = preset.modules.flatMap((module_key) => preset.operations.map((operation) => ({ family_id: familyId, group_id: group.id, module_key, operation })));
    if (rules.length) { const { error } = await admin.from("permission_group_rules").insert(rules); if (error) throw error; }
  }
}
