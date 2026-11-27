import {
  authPassword,
  localPasswordHash,
  PREINSTALLED_PASSWORD,
  PREINSTALLED_USERNAME,
} from "./auth";
import { isConsoleId, type ConsoleId } from "./consoles";
import { randomId, randomSalt, stableId } from "./crypto";
import { emptyHiddenMap, type HiddenMap } from "./game-data";
import type { AdminRequest, AdminSummary } from "./types";
import { catalogTitle, normalizeUsername } from "./validation";

const ACCOUNTS_KEY = "ccq:local-accounts:v2";
const CATALOGS_KEY = "ccq:local-catalogs:v2";
const SESSION_KEY = "ccq:local-session:v2";
export const LOCAL_MODE_KEY = "ccq:auth-mode:v2";
export const LOCAL_REQUEST_EVENT = "ccq:local-request";

export type LocalAdminAccount = {
  username: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  catalogId: string;
  createdAt: string;
};

export type LocalCatalog = {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  contact: string;
  hidden: Partial<Record<ConsoleId, string[]>>;
  requests: AdminRequest[];
  createdAt: string;
};

export type LocalSession = { username: string; catalogId: string };

function now(): string {
  return new Date().toISOString();
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private browsing. The UI still works for this session.
  }
}

function isAccount(value: unknown): value is LocalAdminAccount {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["username"] === "string" &&
    typeof record["displayName"] === "string" &&
    typeof record["salt"] === "string" &&
    typeof record["passwordHash"] === "string" &&
    typeof record["catalogId"] === "string" &&
    typeof record["createdAt"] === "string"
  );
}

function readAccounts(): LocalAdminAccount[] {
  const value = readJson<unknown>(ACCOUNTS_KEY, []);
  return Array.isArray(value) ? value.filter(isAccount) : [];
}

function readCatalogs(): Record<string, LocalCatalog> {
  const value = readJson<unknown>(CATALOGS_KEY, {});
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, LocalCatalog>;
}

function writeAccounts(accounts: LocalAdminAccount[]): void {
  writeJson(ACCOUNTS_KEY, accounts);
}

function makeCatalog(
  account: Pick<LocalAdminAccount, "username" | "displayName" | "catalogId">,
): LocalCatalog {
  return {
    id: account.catalogId,
    ownerId: account.username,
    ownerName: account.displayName,
    title: catalogTitle(account.displayName),
    contact: "",
    hidden: {},
    requests: [],
    createdAt: now(),
  };
}

export function saveLocalCatalog(catalog: LocalCatalog): void {
  const catalogs = readCatalogs();
  catalogs[catalog.id] = catalog;
  writeJson(CATALOGS_KEY, catalogs);
}

export function getLocalCatalog(catalogId: string): LocalCatalog | null {
  const catalog = readCatalogs()[catalogId];
  if (catalog) return catalog;
  const account = readAccounts().find((candidate) => candidate.catalogId === catalogId);
  if (!account) return null;
  const created = makeCatalog(account);
  saveLocalCatalog(created);
  return created;
}

export async function ensureLocalSeed(): Promise<void> {
  const accounts = readAccounts();
  const existing = accounts.find((account) => account.username === PREINSTALLED_USERNAME);
  if (existing) {
    if (!getLocalCatalog(existing.catalogId)) saveLocalCatalog(makeCatalog(existing));
    return;
  }
  const salt = stableId("salt-", `${PREINSTALLED_USERNAME}:${PREINSTALLED_PASSWORD}`);
  const account: LocalAdminAccount = {
    username: PREINSTALLED_USERNAME,
    displayName: "Djamal",
    salt,
    passwordHash: await localPasswordHash(PREINSTALLED_USERNAME, PREINSTALLED_PASSWORD, salt),
    catalogId: stableId("local-", PREINSTALLED_USERNAME),
    createdAt: now(),
  };
  writeAccounts([...accounts, account]);
  saveLocalCatalog(makeCatalog(account));
}

export function setLocalSession(session: LocalSession): void {
  writeJson(SESSION_KEY, session);
  writeJson(LOCAL_MODE_KEY, "local");
}

export function getLocalSession(): LocalSession | null {
  const value = readJson<unknown>(SESSION_KEY, null);
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record["username"] !== "string" || typeof record["catalogId"] !== "string")
    return null;
  return { username: record["username"], catalogId: record["catalogId"] };
}

export function clearLocalSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(LOCAL_MODE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export async function verifyLocalAdmin(
  rawUsername: string,
  password: string,
): Promise<{ account: LocalAdminAccount; catalog: LocalCatalog } | null> {
  await ensureLocalSeed();
  const username = normalizeUsername(rawUsername);
  const account = readAccounts().find((candidate) => candidate.username === username);
  if (!account) {
    // Keep the timing roughly similar for unknown usernames.
    await localPasswordHash(username, password, "missing-account");
    return null;
  }
  const hash = await localPasswordHash(username, password, account.salt);
  if (hash !== account.passwordHash) return null;
  return { account, catalog: getLocalCatalog(account.catalogId) ?? makeCatalog(account) };
}

export async function createLocalAdmin(input: {
  username: string;
  password: string;
  displayName: string;
}): Promise<AdminSummary> {
  await ensureLocalSeed();
  const username = normalizeUsername(input.username);
  const accounts = readAccounts();
  if (accounts.some((account) => account.username === username))
    throw new Error("That username is already taken");
  const salt = randomSalt();
  const displayName = input.displayName.trim();
  const account: LocalAdminAccount = {
    username,
    displayName,
    salt,
    passwordHash: await localPasswordHash(username, input.password, salt),
    catalogId: stableId("local-", `${username}:${Date.now()}`),
    createdAt: now(),
  };
  writeAccounts([...accounts, account]);
  saveLocalCatalog(makeCatalog(account));
  return { id: account.catalogId, username, displayName, createdAt: account.createdAt };
}

export async function changeLocalPassword(
  username: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const accounts = readAccounts();
  const normalized = normalizeUsername(username);
  const index = accounts.findIndex((account) => account.username === normalized);
  const account = accounts[index];
  if (!account) throw new Error("Admin account not found");
  const currentHash = await localPasswordHash(normalized, currentPassword, account.salt);
  if (currentHash !== account.passwordHash) throw new Error("Current password is incorrect");
  const salt = randomSalt();
  const updated: LocalAdminAccount = {
    ...account,
    salt,
    passwordHash: await localPasswordHash(normalized, newPassword, salt),
  };
  accounts[index] = updated;
  writeAccounts(accounts);
}

export function listLocalAdmins(): AdminSummary[] {
  return readAccounts().map((account) => ({
    id: account.catalogId,
    username: account.username,
    displayName: account.displayName,
    createdAt: account.createdAt,
  }));
}

export function getLocalCatalogForSession(): LocalCatalog | null {
  const session = getLocalSession();
  if (!session) return null;
  return getLocalCatalog(session.catalogId);
}

export function hiddenMapFromLocalCatalog(catalog: LocalCatalog): HiddenMap {
  const hidden = emptyHiddenMap();
  for (const [consoleId, titles] of Object.entries(catalog.hidden)) {
    if (!isConsoleId(consoleId) || !Array.isArray(titles)) continue;
    for (const title of titles) if (typeof title === "string") hidden[consoleId].add(title);
  }
  return hidden;
}

export function setLocalHidden(
  catalogId: string,
  consoleId: ConsoleId,
  titles: readonly string[],
  available: boolean,
): LocalCatalog | null {
  const catalog = getLocalCatalog(catalogId);
  if (!catalog) return null;
  const current = new Set(catalog.hidden[consoleId] ?? []);
  for (const title of titles) {
    if (available) current.delete(title);
    else current.add(title);
  }
  catalog.hidden[consoleId] = [...current].sort();
  saveLocalCatalog(catalog);
  return catalog;
}

export function setLocalContact(catalogId: string, contact: string): LocalCatalog | null {
  const catalog = getLocalCatalog(catalogId);
  if (!catalog) return null;
  catalog.contact = contact.trim().slice(0, 30);
  saveLocalCatalog(catalog);
  return catalog;
}

function emitLocalRequest(catalogId: string, request: AdminRequest): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(LOCAL_REQUEST_EVENT, { detail: { catalogId, request } }));
  } catch {
    // CustomEvent may be unavailable in some embedded webviews.
  }
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("ccq-local-requests");
      channel.postMessage({ catalogId, request });
      channel.close();
    }
  } catch {
    // Ignore broadcast errors.
  }
}

export function addLocalRequest(catalogId: string, request: AdminRequest): void {
  let catalog = getLocalCatalog(catalogId);
  if (!catalog) {
    catalog = {
      id: catalogId,
      ownerId: "shared",
      ownerName: "Admin",
      title: "Shared Game Shelf",
      contact: "",
      hidden: {},
      requests: [],
      createdAt: now(),
    };
  }
  if (catalog.requests.some((existing) => existing.id === request.id)) return;
  catalog.requests = [request, ...catalog.requests].slice(0, 200);
  saveLocalCatalog(catalog);
  emitLocalRequest(catalogId, request);
}

export function markLocalRequestRead(catalogId: string, requestId: string): void {
  const catalog = getLocalCatalog(catalogId);
  if (!catalog) return;
  catalog.requests = catalog.requests.map((request) =>
    request.id === requestId ? { ...request, status: "read" } : request,
  );
  saveLocalCatalog(catalog);
}

export function newLocalRequest(input: {
  customerName: string;
  customerPhone: string;
  items: AdminRequest["items"];
}): AdminRequest {
  return {
    id: randomId(),
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    status: "new",
    createdAt: now(),
    items: input.items,
  };
}

/** Kept for parity with cloud auth: local accounts never store the raw PIN. */
export async function localCloudParitySecret(username: string, password: string): Promise<string> {
  return authPassword(username, password);
}
