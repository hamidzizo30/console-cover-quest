import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import { z } from "zod";

import {
  authPassword,
  PREINSTALLED_PASSWORD,
  PREINSTALLED_USERNAME,
  usernameToEmail,
} from "@/lib/auth";
import { CONSOLE_IDS, isConsoleId, type ConsoleId } from "@/lib/consoles";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AdminRequest, AdminSnapshot, AdminSummary, RequestItem } from "@/lib/types";
import {
  catalogTitle,
  isValidDisplayName,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
} from "@/lib/validation";

type AdminClient = SupabaseClient<Database>;
type DbError = { message: string } | null;

async function getAdminClient(): Promise<AdminClient> {
  // Import lazily: this module reads a server-only service-role key and must never
  // be evaluated in the browser bundle.
  const module = await import("@/integrations/supabase/client.server");
  return module.supabaseAdmin;
}

function throwIfError(error: DbError, fallback: string): void {
  if (error) throw new Error(error.message || fallback);
}

function metadataString(user: User | null | undefined, key: string): string | null {
  const metadata = user?.user_metadata as Record<string, unknown> | undefined;
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function requireAdmin(admin: AdminClient, userId: string): Promise<void> {
  const { data, error } = await admin
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  throwIfError(error, "Could not verify admin access");
  if (!data) throw new Error("This account does not have admin access");
}

async function findAuthUserByEmail(admin: AdminClient, email: string): Promise<User | null> {
  const perPage = 200;
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    throwIfError(error, "Could not check existing admin accounts");
    const users = data?.users ?? [];
    const found = users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
    if (found) return found;
    if (users.length < perPage) break;
  }
  return null;
}

async function ensureCatalog(
  admin: AdminClient,
  userId: string,
  displayName: string,
): Promise<{ id: string; title: string; owner_id: string }> {
  const { data, error } = await admin
    .from("shared_catalogs")
    .upsert({ owner_id: userId, title: catalogTitle(displayName) }, { onConflict: "owner_id" })
    .select("id,title,owner_id")
    .single();
  throwIfError(error, "Could not create your shared catalog");
  if (!data) throw new Error("Could not create your shared catalog");
  return data;
}

async function ensureProfileAndCatalog(
  admin: AdminClient,
  userId: string,
): Promise<{
  profile: { id: string; username: string; displayName: string };
  catalog: { id: string; title: string; owner_id: string };
}> {
  const { data: existingProfile, error: profileError } = await admin
    .from("profiles")
    .select("id,username,display_name")
    .eq("id", userId)
    .maybeSingle();
  throwIfError(profileError, "Could not load your admin profile");

  let profile = existingProfile;
  if (!profile) {
    const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
    throwIfError(userError, "Could not load your admin account");
    const user = userData?.user ?? null;
    const username = normalizeUsername(
      metadataString(user, "username") ?? `admin${userId.slice(0, 8)}`,
    );
    const displayName =
      metadataString(user, "display_name") ?? metadataString(user, "username") ?? "Admin";
    const { error: upsertError } = await admin
      .from("profiles")
      .upsert({ id: userId, username, display_name: displayName }, { onConflict: "id" });
    throwIfError(upsertError, "Could not finish your admin profile");
    profile = { id: userId, username, display_name: displayName };
  }

  const catalog = await ensureCatalog(admin, userId, profile.display_name);
  return {
    profile: { id: profile.id, username: profile.username, displayName: profile.display_name },
    catalog,
  };
}

async function grantAdminAccount(
  admin: AdminClient,
  user: User,
  username: string,
  displayName: string,
): Promise<void> {
  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: user.id, username, display_name: displayName }, { onConflict: "id" });
  throwIfError(profileError, "Could not create the admin profile");

  const { error: roleError } = await admin
    .from("user_roles")
    .upsert(
      { user_id: user.id, role: "admin" },
      { onConflict: "user_id,role", ignoreDuplicates: true },
    );
  throwIfError(roleError, "Could not grant admin access");

  await ensureCatalog(admin, user.id, displayName);
}

async function fetchAllExclusions(
  admin: AdminClient,
  ownerId: string,
): Promise<Array<{ consoleId: ConsoleId; gameKey: string }>> {
  const out: Array<{ consoleId: ConsoleId; gameKey: string }> = [];
  const pageSize = 1000;
  for (let start = 0; start < 50000; start += pageSize) {
    const { data, error } = await admin
      .from("game_exclusions")
      .select("console_id,game_key")
      .eq("owner_id", ownerId)
      .order("console_id")
      .order("game_key")
      .range(start, start + pageSize - 1);
    throwIfError(error, "Could not load hidden games");
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const consoleId = typeof row["console_id"] === "string" ? row["console_id"] : "";
      const gameKey = typeof row["game_key"] === "string" ? row["game_key"] : "";
      if (isConsoleId(consoleId) && gameKey) out.push({ consoleId, gameKey });
    }
    if (rows.length < pageSize) break;
  }
  return out;
}

function toRequestItem(value: unknown): RequestItem | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const rawConsole = typeof row["console_id"] === "string" ? row["console_id"] : "";
  const gameTitle = typeof row["game_title"] === "string" ? row["game_title"] : "";
  if (!isConsoleId(rawConsole) || !gameTitle) return null;
  const item: RequestItem = { consoleId: rawConsole, gameTitle };
  if (typeof row["cover"] === "string" && row["cover"]) item.cover = row["cover"];
  if (typeof row["year"] === "number" && Number.isFinite(row["year"])) item.year = row["year"];
  return item;
}

function toAdminRequest(value: unknown): AdminRequest | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const id = typeof row["id"] === "string" ? row["id"] : "";
  const customerName = typeof row["customer_name"] === "string" ? row["customer_name"] : "";
  const customerPhone = typeof row["customer_phone"] === "string" ? row["customer_phone"] : "";
  const createdAt =
    typeof row["created_at"] === "string" ? row["created_at"] : new Date().toISOString();
  if (!id || !customerName || !customerPhone) return null;
  const rawItems = Array.isArray(row["request_items"]) ? row["request_items"] : [];
  const items = rawItems.map(toRequestItem).filter((item): item is RequestItem => item !== null);
  return {
    id,
    customerName,
    customerPhone,
    status: row["status"] === "read" ? "read" : "new",
    createdAt,
    items,
  };
}

async function fetchAllRequests(admin: AdminClient, catalogId: string): Promise<AdminRequest[]> {
  const out: AdminRequest[] = [];
  const pageSize = 500;
  for (let start = 0; start < 50000; start += pageSize) {
    const { data, error } = await admin
      .from("game_requests")
      .select(
        "id,customer_name,customer_phone,status,created_at,request_items(console_id,game_title,cover,year)",
      )
      .eq("catalog_id", catalogId)
      .order("created_at", { ascending: false })
      .range(start, start + pageSize - 1);
    throwIfError(error, "Could not load customer requests");
    const rows = (data ?? []) as unknown[];
    for (const row of rows) {
      const request = toAdminRequest(row);
      if (request) out.push(request);
    }
    if (rows.length < pageSize) break;
  }
  return out;
}

async function fetchAdmins(admin: AdminClient): Promise<AdminSummary[]> {
  const { data: roles, error } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  throwIfError(error, "Could not load admin accounts");
  const ids = (roles ?? []).map((role) => role.user_id);
  if (ids.length === 0) return [];
  const { data: profiles, error: profileError } = await admin
    .from("profiles")
    .select("id,username,display_name,created_at")
    .in("id", ids);
  throwIfError(profileError, "Could not load admin profiles");
  return (profiles ?? []).map((profile) => ({
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    createdAt: profile.created_at,
  }));
}

/**
 * One-time setup: creates the preinstalled Djamal / 0102 admin only while the
 * project has no admins. It never changes an existing admin's password.
 */
export const bootstrapFirstAdmin = createServerFn({ method: "POST" }).handler(async () => {
  const admin = await getAdminClient();
  const { count, error } = await admin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");
  throwIfError(error, "Could not check admin setup");
  if ((count ?? 0) > 0) return { ready: true, created: false };

  const username = PREINSTALLED_USERNAME;
  const displayName = "Djamal";
  const email = usernameToEmail(username);
  const password = await authPassword(username, PREINSTALLED_PASSWORD);
  const metadata = { username, display_name: displayName, bootstrap: "console-cover-quest-v2" };

  const existing = await findAuthUserByEmail(admin, email);
  let user: User;
  if (existing) {
    const { data, error: updateError } = await admin.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: metadata,
    });
    throwIfError(updateError, "Could not prepare the preinstalled admin");
    if (!data.user) throw new Error("Could not prepare the preinstalled admin");
    user = data.user;
  } else {
    const { data, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: metadata,
    });
    throwIfError(createError, "Could not create the preinstalled admin");
    if (!data.user) throw new Error("Could not create the preinstalled admin");
    user = data.user;
  }

  await grantAdminAccount(admin, user, username, displayName);
  return { ready: true, created: true };
});

export const getAdminSnapshot = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminSnapshot> => {
    const admin = await getAdminClient();
    const userId = context.userId;
    if (!userId) throw new Error("Please sign in again");
    await requireAdmin(admin, userId);
    const { profile, catalog } = await ensureProfileAndCatalog(admin, userId);
    const [exclusions, requests, admins] = await Promise.all([
      fetchAllExclusions(admin, userId),
      fetchAllRequests(admin, catalog.id),
      fetchAdmins(admin),
    ]);
    return {
      profile,
      catalog: {
        id: catalog.id,
        title: catalog.title,
        ownerId: catalog.owner_id,
        ownerName: profile.displayName,
        mode: "cloud",
        contact: "",
      },
      exclusions,
      requests,
      admins,
    };
  });

const createAccountSchema = z.object({
  username: z.string().min(2).max(32),
  password: z.string().min(4).max(100),
  displayName: z.string().min(2).max(100),
});

export const createAdminAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(createAccountSchema)
  .handler(async ({ data, context }): Promise<AdminSummary> => {
    const admin = await getAdminClient();
    const userId = context.userId;
    if (!userId) throw new Error("Please sign in again");
    await requireAdmin(admin, userId);
    const username = normalizeUsername(data.username);
    if (!isValidUsername(username))
      throw new Error("Use 2–32 lowercase letters, numbers, dots, dashes or underscores");
    if (!isValidPassword(data.password)) throw new Error("Password must be 4–100 characters");
    if (!isValidDisplayName(data.displayName))
      throw new Error("Display name must be 2–100 characters");

    const displayName = data.displayName.trim();
    const password = await authPassword(username, data.password);
    const { data: created, error } = await admin.auth.admin.createUser({
      email: usernameToEmail(username),
      password,
      email_confirm: true,
      user_metadata: { username, display_name: displayName },
      app_metadata: { role: "admin" },
    });
    if (error) {
      if (/already|exists|registered|duplicate/i.test(error.message)) {
        throw new Error("That username is already taken");
      }
      throw new Error(error.message || "Could not create the admin account");
    }
    if (!created.user) throw new Error("Could not create the admin account");
    await grantAdminAccount(admin, created.user, username, displayName);
    return {
      id: created.user.id,
      username,
      displayName,
      createdAt: created.user.created_at || new Date().toISOString(),
    };
  });

const availabilitySchema = z.object({
  consoleId: z.enum(CONSOLE_IDS),
  gameKeys: z.array(z.string().min(1).max(250)).min(1).max(300),
  available: z.boolean(),
});

export const setGamesAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(availabilitySchema)
  .handler(async ({ data, context }): Promise<{ changed: number }> => {
    const admin = await getAdminClient();
    const userId = context.userId;
    if (!userId) throw new Error("Please sign in again");
    await requireAdmin(admin, userId);
    const keys = [
      ...new Set(
        data.gameKeys.map((key) => key.trim()).filter((key) => key.length > 0 && key.length <= 250),
      ),
    ];
    if (keys.length === 0) return { changed: 0 };

    if (data.available) {
      const { error } = await admin
        .from("game_exclusions")
        .delete()
        .eq("owner_id", userId)
        .eq("console_id", data.consoleId)
        .in("game_key", keys);
      throwIfError(error, "Could not show those games");
    } else {
      const rows = keys.map((gameKey) => ({
        owner_id: userId,
        console_id: data.consoleId,
        game_key: gameKey,
      }));
      const { error } = await admin
        .from("game_exclusions")
        .upsert(rows, { onConflict: "owner_id,console_id,game_key", ignoreDuplicates: true });
      throwIfError(error, "Could not hide those games");
    }
    return { changed: keys.length };
  });

const markReadSchema = z.object({ requestId: z.string().uuid() });

export const markRequestRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(markReadSchema)
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const admin = await getAdminClient();
    const userId = context.userId;
    if (!userId) throw new Error("Please sign in again");
    await requireAdmin(admin, userId);
    const { data: catalog, error: catalogError } = await admin
      .from("shared_catalogs")
      .select("id")
      .eq("owner_id", userId)
      .maybeSingle();
    throwIfError(catalogError, "Could not find your catalog");
    if (!catalog) throw new Error("Could not find your catalog");
    const { error } = await admin
      .from("game_requests")
      .update({ status: "read" })
      .eq("id", data.requestId)
      .eq("catalog_id", catalog.id);
    throwIfError(error, "Could not mark the request as read");
    return { ok: true };
  });

const scannedRequestSchema = z.object({
  catalogId: z.string().uuid(),
  requestId: z.string().uuid(),
  customerName: z.string().trim().min(2).max(100),
  customerPhone: z.string().trim().min(5).max(30).regex(/^[0-9+() .-]+$/),
  createdAt: z.string().datetime({ offset: true }),
  items: z
    .array(
      z.object({
        consoleId: z.enum(CONSOLE_IDS),
        gameTitle: z.string().trim().min(1).max(250),
      }),
    )
    .min(1)
    .max(50),
});

export const saveScannedRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(scannedRequestSchema)
  .handler(async ({ data, context }): Promise<AdminRequest> => {
    const admin = await getAdminClient();
    const userId = context.userId;
    if (!userId) throw new Error("Please sign in again");
    await requireAdmin(admin, userId);

    const { data: catalog, error: catalogError } = await admin
      .from("shared_catalogs")
      .select("id")
      .eq("id", data.catalogId)
      .eq("owner_id", userId)
      .maybeSingle();
    throwIfError(catalogError, "Could not verify your catalog");
    if (!catalog) throw new Error("This request belongs to a different admin catalog");

    const { data: existing, error: existingError } = await admin
      .from("game_requests")
      .select("id")
      .eq("id", data.requestId)
      .maybeSingle();
    throwIfError(existingError, "Could not check the scanned request");
    if (existing) throw new Error("This request was already scanned and saved");

    const titles = [...new Set(data.items.map((item) => item.gameTitle))];
    const { data: exclusions, error: exclusionError } = await admin
      .from("game_exclusions")
      .select("console_id,game_key")
      .eq("owner_id", userId)
      .in("game_key", titles);
    throwIfError(exclusionError, "Could not verify game availability");
    const unavailable = data.items.some((item) =>
      (exclusions ?? []).some(
        (entry) => entry.console_id === item.consoleId && entry.game_key === item.gameTitle,
      ),
    );
    if (unavailable) throw new Error("A selected game is no longer available");

    const { error: requestError } = await admin.from("game_requests").insert({
      id: data.requestId,
      catalog_id: data.catalogId,
      customer_name: data.customerName,
      customer_phone: data.customerPhone,
      created_at: data.createdAt,
      status: "new",
    });
    if (requestError) {
      if (/duplicate|unique/i.test(requestError.message)) {
        throw new Error("This request was already scanned and saved");
      }
      throw new Error(requestError.message || "Could not save the scanned request");
    }

    const { error: itemsError } = await admin.from("request_items").insert(
      data.items.map((item) => ({
        request_id: data.requestId,
        console_id: item.consoleId,
        game_title: item.gameTitle,
      })),
    );
    if (itemsError) {
      await admin.from("game_requests").delete().eq("id", data.requestId);
      throw new Error(itemsError.message || "Could not save the selected games");
    }

    return {
      id: data.requestId,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      createdAt: data.createdAt,
      status: "new",
      items: data.items,
    };
  });
