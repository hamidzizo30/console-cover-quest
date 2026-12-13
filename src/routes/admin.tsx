import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { QRCodeCanvas } from "qrcode.react";
import {
  History,
  Pencil,
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Clipboard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  KeyRound,
  LogOut,
  QrCode,
  RefreshCcw,
  Search,
  ShieldCheck,
  ScanLine,
  Smartphone,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { RequestScanner } from "@/components/request-scanner";
import { Button } from '@/components/ui/button';
import { GameValueEditor } from '@/components/game-value-editor';
import { applyGameValues, formatPrice, readLocalOverrides, type GameOverride } from '@/lib/game-values';
import {
  AgeFilter,
  BrandLockup,
  Chip,
  EmptyState,
  Field,
  GameCover,
  inputClass,
  LoadingScreen,
  StatusBanner,
} from "@/components/game-shelf";
import { authPassword } from "@/lib/auth";
import {
  chunk,
  CONSOLES,
  CONSOLE_IDS,
  filterGames,
  formatDateTime,
  formatSize,
  getConsole,
  isConsoleId,
  type ConsoleId,
  type Filters,
  type Game,
} from "@/lib/consoles";
import { randomId } from "@/lib/crypto";
import { addToHistory, groupByDay, readHistory } from "@/lib/request-history";
import {
  emptyHiddenMap,
  hiddenMapFromExclusions,
  loadAllGames,
  useGames,
  type HiddenMap,
} from "@/lib/game-data";
import {
  changeLocalPassword,
  createLocalAdmin,
  ensureLocalSeed,
  getLocalCatalogForSession,
  getLocalSession,
  hiddenMapFromLocalCatalog,
  listLocalAdmins,
  LOCAL_MODE_KEY,
  LOCAL_REQUEST_EVENT,
  markLocalRequestRead,
  setLocalContact,
  setLocalHidden,
  clearLocalSession,
} from "@/lib/local-data";
import { buildShareParam, shareUrl } from "@/lib/share";
import type {
  AdminCatalog,
  AdminRequest,
  AdminSnapshot,
  AdminSummary,
  RequestItem,
} from "@/lib/types";
import {
  catalogTitle,
  friendlyError,
  isValidDisplayName,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
} from "@/lib/validation";
import { supabase } from "@/integrations/supabase/client";
import {
  createAdminAccount,
  getAdminSnapshot,
  markRequestRead as markCloudRequestRead,
  setGamesAvailability,
} from "@/functions/admin.functions";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin dashboard — Game Shelf" },
      {
        name: "description",
        content: "Manage available games, QR codes, requests and admin accounts.",
      },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: "Admin dashboard — Game Shelf" },
      { property: "og:description", content: "Manage your shared console game shelf." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminDashboardPage,
});

type Mode = "cloud" | "local";
type Tab = "library" | "qr" | "scan" | "requests" | "history" | "admins";

type DashboardData = {
  mode: Mode;
  profile: { id: string; username: string; displayName: string };
  catalog: AdminCatalog;
  admins: AdminSummary[];
  hidden: HiddenMap;
  requests: AdminRequest[];
};

const PAGE = 48;
const defaultFilters: Filters = { q: "", genre: null, maxAge: null, sort: "rating" };

function fromSnapshot(snapshot: AdminSnapshot): DashboardData {
  return {
    mode: "cloud",
    profile: snapshot.profile,
    catalog: snapshot.catalog,
    admins: snapshot.admins,
    hidden: hiddenMapFromExclusions(snapshot.exclusions),
    requests: snapshot.requests,
  };
}

function localDashboard(): DashboardData | null {
  const catalog = getLocalCatalogForSession();
  const session = getLocalSession();
  if (!catalog || !session) return null;
  const admins = listLocalAdmins();
  const current = admins.find((admin) => admin.username === session.username) ?? admins[0];
  return {
    mode: "local",
    profile: {
      id: current?.id ?? session.username,
      username: session.username,
      displayName: current?.displayName ?? catalog.ownerName,
    },
    catalog: {
      id: catalog.id,
      title: catalog.title,
      ownerId: session.username,
      ownerName: catalog.ownerName,
      mode: "local",
      contact: catalog.contact,
    },
    admins,
    hidden: hiddenMapFromLocalCatalog(catalog),
    requests: catalog.requests,
  };
}

function requestHeadline(request: AdminRequest): string {
  const count = request.items.length;
  return `${request.customerName} requested ${count} ${count === 1 ? "game" : "games"}`;
}

function requestBody(request: AdminRequest): string {
  const games = request.items
    .slice(0, 3)
    .map((item) => item.gameTitle)
    .join(", ");
  const more = request.items.length > 3 ? ` +${request.items.length - 3} more` : "";
  return `${formatDateTime(request.createdAt)} · ${games}${more}`;
}

function showBrowserNotification(request: AdminRequest): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(requestHeadline(request), {
      body: `${requestBody(request)} · ${request.customerPhone}`,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: `game-shelf-${request.id}`,
    });
  } catch {
    // Some mobile browsers only allow service-worker notifications.
  }
}

function parseRequestItem(value: unknown): RequestItem | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const rawConsole =
    typeof row["consoleId"] === "string"
      ? row["consoleId"]
      : typeof row["console_id"] === "string"
        ? row["console_id"]
        : "";
  const gameTitle =
    typeof row["gameTitle"] === "string"
      ? row["gameTitle"]
      : typeof row["game_title"] === "string"
        ? row["game_title"]
        : "";
  if (!isConsoleId(rawConsole) || !gameTitle) return null;
  const item: RequestItem = { consoleId: rawConsole, gameTitle };
  if (typeof row["cover"] === "string" && row["cover"]) item.cover = row["cover"];
  if (typeof row["year"] === "number" && Number.isFinite(row["year"])) item.year = row["year"];
  return item;
}

function parseBroadcastRequest(value: unknown): AdminRequest | null {
  if (typeof value !== "object" || value === null) return null;
  const wrapper = value as Record<string, unknown>;
  const candidate = wrapper["request"] ?? value;
  if (typeof candidate !== "object" || candidate === null) return null;
  const row = candidate as Record<string, unknown>;
  const id = typeof row["id"] === "string" ? row["id"] : randomId();
  const customerName =
    typeof row["customerName"] === "string"
      ? row["customerName"]
      : typeof row["customer_name"] === "string"
        ? row["customer_name"]
        : "";
  const customerPhone =
    typeof row["customerPhone"] === "string"
      ? row["customerPhone"]
      : typeof row["customer_phone"] === "string"
        ? row["customer_phone"]
        : "";
  const createdAt =
    typeof row["createdAt"] === "string"
      ? row["createdAt"]
      : typeof row["created_at"] === "string"
        ? row["created_at"]
        : new Date().toISOString();
  if (!customerName || !customerPhone) return null;
  const items = Array.isArray(row["items"])
    ? row["items"].map(parseRequestItem).filter((item): item is RequestItem => item !== null)
    : [];
  return {
    id,
    customerName,
    customerPhone,
    status: row["status"] === "read" ? "read" : "new",
    createdAt,
    items,
  };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "admin"
  );
}

function AdminDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [overrides, setOverrides] = useState<GameOverride[]>([]);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [valuesLoading, setValuesLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("library");
  const [history, setHistory] = useState<AdminRequest[]>([]);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<AdminRequest | null>(null);
  const [saving, setSaving] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  const [selectedConsole, setSelectedConsole] = useState<ConsoleId>("ps4");
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [showHiddenOnly, setShowHiddenOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const [shareLink, setShareLink] = useState("");
  const [shareLoading, setShareLoading] = useState(false);
  const [shareWarning, setShareWarning] = useState<string | null>(null);
  const [contactInput, setContactInput] = useState("");

  const [newUsername, setNewUsername] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [changedPassword, setChangedPassword] = useState("");
  const [changedPasswordConfirm, setChangedPasswordConfirm] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const modeRef = useRef<Mode | "checking">("checking");
  const catalogIdRef = useRef<string | null>(null);
  const knownRequestIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    setHistory(data?.requests.length ? addToHistory(data.requests) : readHistory());
  }, [data?.requests]);

  useEffect(() => {
    setNotificationPermission(
      typeof Notification === "undefined" ? "unsupported" : Notification.permission,
    );
  }, []);

  useEffect(() => {
    let alive = true;
    const initialize = async () => {
      const storedMode =
        typeof window === "undefined" ? null : window.localStorage.getItem(LOCAL_MODE_KEY);
      if (storedMode === "local" || getLocalSession()) {
        await ensureLocalSeed();
        const local = localDashboard();
        if (local && alive) {
          setData(local);
          setNotice(
            "Local preview mode: data is saved on this device. Cloud sync activates automatically when the backend is configured.",
          );
          return;
        }
      }
      try {
        const { data: authData } = await supabase.auth.getSession();
        if (!authData.session) throw new Error("Please sign in again");
        const snapshot = await getAdminSnapshot();
        if (!alive) return;
        setData(fromSnapshot(snapshot));
        window.localStorage.setItem(LOCAL_MODE_KEY, "cloud");
      } catch (cause) {
        await ensureLocalSeed();
        const local = localDashboard();
        if (local && alive) {
          setData(local);
          setNotice(
            friendlyError(cause, "Cloud sync is unavailable. Local preview mode is ready."),
          );
          window.localStorage.setItem(LOCAL_MODE_KEY, "local");
        } else if (alive) {
          await navigate({ to: "/", replace: true });
        }
      }
    };
    void initialize();
    return () => {
      alive = false;
    };
  }, [navigate]);

  useEffect(() => {
    modeRef.current = data?.mode ?? "checking";
    catalogIdRef.current = data?.catalog.id ?? null;
  }, [data]);

  useEffect(() => {
    knownRequestIds.current = new Set((data?.requests ?? []).map((request) => request.id));
  }, [data?.requests]);

  const refresh = useCallback(async (announce = false) => {
    const mode = modeRef.current;
    if (mode === "cloud") {
      try {
        const next = fromSnapshot(await getAdminSnapshot());
        if (announce) {
          const fresh = next.requests.find((request) => !knownRequestIds.current.has(request.id));
          if (fresh) {
            knownRequestIds.current.add(fresh.id);
            setToast(fresh);
            showBrowserNotification(fresh);
          }
        }
        setData(next);
      } catch (cause) {
        setNotice(friendlyError(cause, "Could not refresh cloud data."));
      }
      return;
    }
    if (mode === "local") {
      const next = localDashboard();
      if (!next) return;
      if (announce) {
        const fresh = next.requests.find((request) => !knownRequestIds.current.has(request.id));
        if (fresh) {
          knownRequestIds.current.add(fresh.id);
          setToast(fresh);
          showBrowserNotification(fresh);
        }
      }
      setData(next);
    }
  }, []);

  const announceBroadcastRequest = useCallback(
    (request: AdminRequest) => {
      if (knownRequestIds.current.has(request.id)) return;
      knownRequestIds.current.add(request.id);
      setToast(request);
      showBrowserNotification(request);
      void refresh(false);
    },
    [refresh],
  );

  const mode = data?.mode;
  const catalogId = data?.catalog.id;

  useEffect(() => {
    if (!data) return;
    let alive = true;
    setValuesLoading(true);
    if (data.mode === 'local') {
      setOverrides(readLocalOverrides(data.catalog.id));
      setValuesLoading(false);
      return;
    }
    const ownerId = data.profile.id;
    async function loadValues() {
      const rows: GameOverride[] = [];
      for (let start = 0; start < 50000; start += 1000) {
        const result = await supabase.from('game_overrides').select('console_id,game_key,size_gb,price_da').eq('owner_id', ownerId).order('console_id').order('game_key').range(start, start + 999);
        if (result.error) throw new Error(result.error.message);
        for (const row of result.data ?? []) {
          if (isConsoleId(row.console_id)) rows.push({ consoleId: row.console_id, gameKey: row.game_key, size: Number(row.size_gb), price: row.price_da });
        }
        if ((result.data?.length ?? 0) < 1000) break;
      }
      if (alive) setOverrides(rows);
    }
    void loadValues().catch(cause => { if (alive) setError(friendlyError(cause, 'Could not load game prices.')); }).finally(() => { if (alive) setValuesLoading(false); });
    return () => { alive = false; };
  }, [data?.mode, data?.profile.id, data?.catalog.id]);

  async function saveGameValues(value: GameOverride) {
    if (!data) throw new Error('Please sign in again.');
    const next = [...overrides.filter(o => !(o.consoleId === value.consoleId && o.gameKey === value.gameKey)), value];
    if (data.mode === 'cloud') {
      const result = await supabase.from('game_overrides').upsert({ owner_id: data.profile.id, console_id: value.consoleId, game_key: value.gameKey, size_gb: value.size, price_da: value.price }, { onConflict: 'owner_id,console_id,game_key' });
      if (result.error) throw new Error(result.error.message);
    } else {
      localStorage.setItem(`ccq:game-values:${data.catalog.id}`, JSON.stringify(next));
    }
    setOverrides(next);
  }

  useEffect(() => {
    if (mode !== "cloud" || !catalogId) return;
    const dbChannel = supabase
      .channel(`admin-db-${catalogId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "game_requests",
          filter: `catalog_id=eq.${catalogId}`,
        },
        () => {
          window.setTimeout(() => void refresh(true), 350);
        },
      )
      .subscribe();
    const broadcastChannel = supabase
      .channel(`ccq-${catalogId}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "new-request" }, (payload) => {
        const request = parseBroadcastRequest(payload["payload"]);
        if (request) announceBroadcastRequest(request);
      })
      .subscribe();
    const interval = window.setInterval(() => void refresh(true), 30_000);
    return () => {
      window.clearInterval(interval);
      void supabase.removeChannel(dbChannel);
      void supabase.removeChannel(broadcastChannel);
    };
  }, [mode, catalogId, refresh, announceBroadcastRequest]);

  useEffect(() => {
    if (mode !== "local" || !catalogId) return;
    const onCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ catalogId?: string }>).detail;
      if (!detail || detail.catalogId === catalogId) void refresh(true);
    };
    const onStorage = () => void refresh(true);
    window.addEventListener(LOCAL_REQUEST_EVENT, onCustomEvent);
    window.addEventListener("storage", onStorage);
    let channel: BroadcastChannel | undefined;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("ccq-local-requests");
        channel.onmessage = (event: MessageEvent<{ catalogId?: string }>) => {
          if (!event.data?.catalogId || event.data.catalogId === catalogId) void refresh(true);
        };
      }
    } catch {
      channel = undefined;
    }
    return () => {
      window.removeEventListener(LOCAL_REQUEST_EVENT, onCustomEvent);
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [mode, catalogId, refresh]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 9000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    setContactInput(data?.catalog.contact ?? "");
  }, [data?.catalog.contact]);

  useEffect(() => {
    let alive = true;
    const build = async () => {
      if (!data || typeof window === "undefined") return;
      if (data.mode === "cloud") {
        setShareLink(shareUrl(window.location.origin, data.catalog.id));
        setShareWarning(null);
        setShareLoading(false);
        return;
      }
      setShareLoading(true);
      try {
        const games = await loadAllGames();
        const param = buildShareParam({
          catalogId: data.catalog.id,
          title: data.catalog.title,
          ownerName: data.catalog.ownerName,
          contact: data.catalog.contact,
          hiddenByConsole: data.hidden,
          gamesByConsole: games,
          overrides,
        });
        const link = shareUrl(window.location.origin, data.catalog.id, param);
        if (!alive) return;
        setShareLink(link);
        setShareWarning(
          link.length > 2800
            ? "This QR is dense because many games are hidden. For a shorter QR, use cloud sync or hide fewer games."
            : null,
        );
      } catch (cause) {
        if (alive) setShareWarning(friendlyError(cause, "Could not build the local QR link."));
      } finally {
        if (alive) setShareLoading(false);
      }
    };
    void build();
    return () => {
      alive = false;
    };
  }, [data, overrides]);

  const { games: baseGames, loading: gamesLoading, error: gamesError } = useGames(selectedConsole);
  const games = useMemo(() => applyGameValues(baseGames, selectedConsole, overrides), [baseGames, selectedConsole, overrides]);
  const hiddenSet = useMemo(
    () => data?.hidden[selectedConsole] ?? new Set<string>(),
    [data?.hidden, selectedConsole],
  );
  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    games.forEach((game) =>
      game.genres?.forEach((genre) => counts.set(genre, (counts.get(genre) ?? 0) + 1)),
    );
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([genre]) => genre);
  }, [games]);
  const filteredGames = useMemo(() => {
    const list = filterGames(games, filters);
    return showHiddenOnly ? list.filter((game) => hiddenSet.has(game.title)) : list;
  }, [games, filters, showHiddenOnly, hiddenSet]);
  const hiddenInConsole = useMemo(
    () => games.filter((game) => hiddenSet.has(game.title)).length,
    [games, hiddenSet],
  );
  const unreadCount = (data?.requests ?? []).filter((request) => request.status === "new").length;

  function updateFilters(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setLimit(PAGE);
  }

  function updateHidden(consoleId: ConsoleId, titles: readonly string[], available: boolean) {
    setData((current) => {
      if (!current) return current;
      const hidden: HiddenMap = {
        ...current.hidden,
        [consoleId]: new Set(current.hidden[consoleId]),
      };
      for (const title of titles) {
        if (available) hidden[consoleId].delete(title);
        else hidden[consoleId].add(title);
      }
      return { ...current, hidden };
    });
  }

  async function applyAvailability(
    consoleId: ConsoleId,
    titles: readonly string[],
    available: boolean,
  ) {
    if (!data || titles.length === 0) return;
    setError(null);
    setSaving(true);
    updateHidden(consoleId, titles, available);
    try {
      if (data.mode === "local") {
        setLocalHidden(data.catalog.id, consoleId, titles, available);
      } else {
        for (const batch of chunk(titles, 250)) {
          await setGamesAvailability({ data: { consoleId, gameKeys: batch, available } });
        }
      }
      await refresh(false);
      setNotice(
        `${available ? "Shown" : "Hidden"} ${titles.length} ${titles.length === 1 ? "game" : "games"} in ${getConsole(consoleId)?.name ?? consoleId}.`,
      );
    } catch (cause) {
      await refresh(false);
      setError(friendlyError(cause, "Could not save game availability."));
    } finally {
      setSaving(false);
    }
  }

  async function markRead(request: AdminRequest) {
    if (!data || request.status === "read") return;
    setData((current) =>
      current
        ? {
            ...current,
            requests: current.requests.map((item) =>
              item.id === request.id ? { ...item, status: "read" } : item,
            ),
          }
        : current,
    );
    try {
      if (data.mode === "cloud") await markCloudRequestRead({ data: { requestId: request.id } });
      else markLocalRequestRead(data.catalog.id, request.id);
    } catch (cause) {
      setError(friendlyError(cause, "Could not mark the request as read."));
      await refresh(false);
    }
  }

  async function enableNotifications() {
    if (typeof Notification === "undefined") {
      setError("This browser does not support notifications.");
      return;
    }
    const result = await Notification.requestPermission();
    setNotificationPermission(result);
    if (result === "granted")
      setNotice("Notifications are on. Keep this admin page open to receive new request alerts.");
  }

  async function copyShareLink() {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      setNotice("QR link copied. Paste it anywhere or print the QR code.");
    } catch {
      setError("Could not copy the link. Select it from the box instead.");
    }
  }

  function downloadQr() {
    const canvas = document.getElementById("admin-qr-canvas") as HTMLCanvasElement | null;
    if (!canvas || !data) return;
    const anchor = document.createElement("a");
    anchor.download = `${slugify(data.catalog.ownerName)}-game-shelf-qr.png`;
    anchor.href = canvas.toDataURL("image/png");
    anchor.click();
  }

  async function saveContact() {
    if (!data) return;
    if (data.mode !== "local") {
      setNotice("Cloud mode sends in-app notifications. No SMS number is needed.");
      return;
    }
    const updated = setLocalContact(data.catalog.id, contactInput);
    if (updated) {
      setData((current) =>
        current
          ? { ...current, catalog: { ...current.catalog, contact: updated.contact } }
          : current,
      );
      setNotice("Notification number saved. Generate a fresh QR code so customers receive it.");
    }
  }

  async function onCreateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setAccountError(null);
    setAccountSuccess(null);
    const username = normalizeUsername(newUsername);
    if (!isValidUsername(username)) {
      setAccountError("Use 2–32 lowercase letters, numbers, dots, dashes or underscores.");
      return;
    }
    if (!isValidDisplayName(newDisplayName)) {
      setAccountError("Display name must be 2–100 characters.");
      return;
    }
    if (!isValidPassword(newPassword)) {
      setAccountError("Password must be at least 4 characters.");
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setAccountError("Passwords do not match.");
      return;
    }
    setAccountBusy(true);
    try {
      if (data.mode === "cloud") {
        await createAdminAccount({
          data: { username, password: newPassword, displayName: newDisplayName.trim() },
        });
      } else {
        await createLocalAdmin({
          username,
          password: newPassword,
          displayName: newDisplayName.trim(),
        });
      }
      setNewUsername("");
      setNewDisplayName("");
      setNewPassword("");
      setNewPasswordConfirm("");
      setAccountSuccess(
        `Admin account “${username}” created. They can sign in with the password you entered.`,
      );
      await refresh(false);
    } catch (cause) {
      setAccountError(friendlyError(cause, "Could not create the admin account."));
    } finally {
      setAccountBusy(false);
    }
  }

  async function onChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setPasswordError(null);
    setPasswordSuccess(null);
    if (!isValidPassword(changedPassword)) {
      setPasswordError("New password must be at least 4 characters.");
      return;
    }
    if (changedPassword !== changedPasswordConfirm) {
      setPasswordError("Passwords do not match.");
      return;
    }
    if (data.mode === "local" && !currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    setPasswordBusy(true);
    try {
      if (data.mode === "cloud") {
        const secret = await authPassword(data.profile.username, changedPassword);
        const { error: updateError } = await supabase.auth.updateUser({ password: secret });
        if (updateError) throw updateError;
      } else {
        await changeLocalPassword(data.profile.username, currentPassword, changedPassword);
      }
      setCurrentPassword("");
      setChangedPassword("");
      setChangedPasswordConfirm("");
      setPasswordSuccess("Password changed. Use the new password the next time you sign in.");
    } catch (cause) {
      setPasswordError(friendlyError(cause, "Could not change the password."));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function signOut() {
    try {
      if (data?.mode === "cloud") await supabase.auth.signOut();
    } catch {
      // Local sign-out still works.
    }
    clearLocalSession();
    if (typeof window !== "undefined") window.localStorage.removeItem(LOCAL_MODE_KEY);
    await navigate({ to: "/", replace: true });
  }

  if (!data) return <LoadingScreen label="Opening your admin dashboard…" />;

  const selectedConsoleDefinition = getConsole(selectedConsole);
  const matchingTitles = filteredGames.map((game) => game.title);

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <BrandLockup compact />
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground sm:inline-flex">
              {data.mode === "cloud" ? "Cloud sync" : "Local preview"}
            </span>
            <button
              type="button"
              onClick={() => void refresh(true)}
              className="grid size-10 place-items-center rounded-full border bg-card text-muted-foreground hover:bg-accent"
              aria-label="Refresh"
            >
              <RefreshCcw className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-10 items-center gap-2 rounded-full border bg-card px-3 text-sm font-semibold hover:bg-accent"
            >
              <LogOut className="size-4" /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
        <nav
          className="no-scrollbar mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3 sm:px-6"
          aria-label="Admin sections"
        >
          <TabButton
            active={tab === "library"}
            onClick={() => setTab("library")}
            icon={<Folder className="size-4" />}
            label="Library"
          />
          <TabButton
            active={tab === "qr"}
            onClick={() => setTab("qr")}
            icon={<QrCode className="size-4" />}
            label="QR code"
          />
          <TabButton
            active={tab === "scan"}
            onClick={() => setTab("scan")}
            icon={<ScanLine className="size-4" />}
            label="Scan request"
          />
          <TabButton
            active={tab === "requests"}
            onClick={() => setTab("requests")}
            icon={<Bell className="size-4" />}
            label="Requests"
            badge={unreadCount}
          />
          <TabButton
            active={tab === "history"}
            onClick={() => setTab("history")}
            icon={<History className="size-4" />}
            label="History"
          />
          <TabButton
            active={tab === "admins"}
            onClick={() => setTab("admins")}
            icon={<Users className="size-4" />}
            label="Accounts"
          />
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {editingGame && <GameValueEditor game={editingGame} consoleId={selectedConsole} onClose={() => setEditingGame(null)} onSave={saveGameValues} />}
        <section className="mb-6 overflow-hidden rounded-3xl border bg-gradient-to-br from-primary to-primary/80 p-6 text-primary-foreground shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-primary-foreground/75">
                Welcome back, {data.profile.displayName}
              </p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">
                {data.catalog.title}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-primary-foreground/80">
                Turn off games you don't have, share your catalog QR, then scan each customer’s
                request QR to save their name, phone and game list.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat value={String(data.admins.length)} label="Admins" />
              <Stat value={String(unreadCount)} label="New" />
              <Stat
                value={String(
                  CONSOLE_IDS.reduce((sum, consoleId) => sum + data.hidden[consoleId].size, 0),
                )}
                label="Hidden"
              />
            </div>
          </div>
        </section>

        {notice && (
          <div className="mb-4">
            <StatusBanner tone="warning" onDismiss={() => setNotice(null)}>
              {notice}
            </StatusBanner>
          </div>
        )}
        {error && (
          <div className="mb-4">
            <StatusBanner tone="error" onDismiss={() => setError(null)}>
              {error}
            </StatusBanner>
          </div>
        )}

        {tab === "library" && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">Game availability</h2>
                <p className="text-sm text-muted-foreground">
                  Visible games appear in your QR catalog. Hide the ones you don't have.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving || matchingTitles.length === 0}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Show all ${matchingTitles.length} matching games in ${selectedConsoleDefinition?.name ?? selectedConsole}?`,
                      )
                    ) {
                      void applyAvailability(selectedConsole, matchingTitles, true);
                    }
                  }}
                  className="rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50"
                >
                  Show matching
                </button>
                <button
                  type="button"
                  disabled={saving || matchingTitles.length === 0}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Hide all ${matchingTitles.length} matching games in ${selectedConsoleDefinition?.name ?? selectedConsole}?`,
                      )
                    ) {
                      void applyAvailability(selectedConsole, matchingTitles, false);
                    }
                  }}
                  className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  Hide matching
                </button>
              </div>
            </div>

            <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {CONSOLES.map((console) => {
                const hiddenCount = data.hidden[console.id].size;
                return (
                  <button
                    key={console.id}
                    type="button"
                    onClick={() => {
                      setSelectedConsole(console.id);
                      setLimit(PAGE);
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-semibold transition ${selectedConsole === console.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`}
                  >
                    <Folder className="size-4" /> {console.name}
                    {hiddenCount > 0 && (
                      <span className="rounded-full bg-background/20 px-2 py-0.5 text-xs">
                        {hiddenCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="rounded-3xl border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold">
                    {selectedConsoleDefinition?.name} folder
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {gamesLoading
                      ? "Loading…"
                      : `${games.length - hiddenInConsole} visible · ${hiddenInConsole} hidden of ${games.length} games`}
                  </p>
                </div>
                <select
                  aria-label="Sort games"
                  value={filters.sort}
                  onChange={(event) =>
                    updateFilters({ sort: event.target.value as Filters["sort"] })
                  }
                  className="rounded-full border bg-background px-3 py-2 text-sm"
                >
                  <option value="az">A–Z</option>
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="rating">Top rated</option>
                </select>
              </div>
              <label className="mt-4 flex items-center gap-2 rounded-2xl border bg-background px-4 py-3">
                <Search className="size-4 text-muted-foreground" />
                <input
                  value={filters.q}
                  onChange={(event) => updateFilters({ q: event.target.value })}
                  placeholder="Search games in this folder"
                  className="w-full bg-transparent text-base outline-none"
                />
              </label>
              <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1">
                <Chip active={!showHiddenOnly} onClick={() => setShowHiddenOnly(false)}>
                  All games
                </Chip>
                <Chip active={showHiddenOnly} onClick={() => setShowHiddenOnly(true)}>
                  Hidden only
                </Chip>
                <Chip active={!filters.genre} onClick={() => updateFilters({ genre: null })}>
                  All genres
                </Chip>
                {genres.slice(0, 12).map((genre) => (
                  <Chip
                    key={genre}
                    active={filters.genre === genre}
                    onClick={() => updateFilters({ genre })}
                  >
                    {genre}
                  </Chip>
                ))}
              </div>
              <div className="mt-3">
                <AgeFilter
                  value={filters.maxAge}
                  onChange={(maxAge) => updateFilters({ maxAge })}
                />
              </div>
            </div>

            {gamesError && <StatusBanner tone="error">{gamesError}</StatusBanner>}
            {gamesLoading ? (
              <div className="grid place-items-center rounded-3xl border bg-card py-16 text-sm text-muted-foreground">
                Loading games…
              </div>
            ) : filteredGames.length === 0 ? (
              <EmptyState
                title="No games match"
                description="Try another search or choose a different folder."
              />
            ) : (
              <>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {filteredGames.slice(0, limit).map((game) => {
                    const isHidden = hiddenSet.has(game.title);
                    return (
                      <li key={game.title} className="min-w-0">
                        <div
                          className={`rounded-lg border p-1.5 transition ${isHidden ? "border-destructive/30 bg-destructive/5 opacity-75" : "bg-card"}`}
                        >
                          <GameCover game={game} className="w-full rounded-md" />
                          <p className="mt-2 truncate text-sm font-semibold">
                            {game.title}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[game.year, game.genres?.[0], game.size != null ? formatSize(game.size) : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <button
                            type="button"
                            disabled={saving}
                            data-availability={game.title}
                            onClick={() =>
                              void applyAvailability(selectedConsole, [game.title], isHidden)
                            }
                            className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-bold transition disabled:opacity-50 ${isHidden ? "bg-destructive/10 text-destructive hover:bg-destructive/20" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
                          >
                            {isHidden ? (
                              <EyeOff className="size-3.5" />
                            ) : (
                              <Eye className="size-3.5" />
                            )}
                            {isHidden ? "Hidden" : "Available"}
                          </button>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="min-w-0"><p className="text-sm font-bold text-primary">{formatPrice(game.price ?? 0)}</p>{game.size != null && <p className="text-xs text-muted-foreground">{formatSize(game.size)}</p>}</div>
                            <Button variant="outline" size="icon" disabled={valuesLoading} title="Edit storage and price" aria-label={`Edit ${game.title}`} onClick={() => setEditingGame(game)}><Pencil /></Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {limit < filteredGames.length && (
                  <button
                    type="button"
                    onClick={() => setLimit((current) => current + PAGE * 2)}
                    className="w-full rounded-2xl border bg-card py-3 font-semibold hover:bg-accent"
                  >
                    Show more ({filteredGames.length - limit} left)
                  </button>
                )}
              </>
            )}
          </section>
        )}

        {tab === "qr" && (
          <section className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-3xl border bg-card p-6 text-center shadow-sm">
              <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2 text-sm font-semibold text-accent-foreground">
                <QrCode className="size-4" /> {data.catalog.ownerName}'s QR
              </div>
              <div className="mx-auto grid size-[270px] place-items-center rounded-3xl border bg-white p-4 shadow-inner">
                {shareLoading || !shareLink ? (
                  <div className="text-center text-sm text-muted-foreground">
                    <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
                    Building QR…
                  </div>
                ) : (
                  <QRCodeCanvas
                    id="admin-qr-canvas"
                    value={shareLink}
                    size={234}
                    level="L"
                    bgColor="#ffffff"
                    fgColor="#172033"
                    marginSize={1}
                  />
                )}
              </div>
              <h2 className="mt-5 font-display text-xl font-bold">
                Scan to open the customer catalog
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                This link opens the folders page directly. Customers cannot see the admin login, and
                only available games are shown.
              </p>
              {shareWarning && (
                <div className="mt-4">
                  <StatusBanner tone="warning">{shareWarning}</StatusBanner>
                </div>
              )}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyShareLink()}
                  disabled={!shareLink}
                  className="inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-accent disabled:opacity-50"
                >
                  <Clipboard className="size-4" /> Copy link
                </button>
                <button
                  type="button"
                  onClick={downloadQr}
                  disabled={!shareLink || shareLoading}
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  <Download className="size-4" /> Download PNG
                </button>
                <button
                  type="button"
                  onClick={() => window.open(shareLink, "_blank", "noopener,noreferrer")}
                  disabled={!shareLink}
                  className="inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-accent disabled:opacity-50"
                >
                  <ExternalLink className="size-4" /> Preview
                </button>
              </div>
            </div>
            <div className="space-y-5">
              <div className="rounded-3xl border bg-card p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">Share link</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Each admin account gets its own catalog link and QR code.
                </p>
                <textarea
                  readOnly
                  value={shareLink}
                  rows={5}
                  className="mt-4 w-full resize-none rounded-2xl border bg-background p-3 font-mono text-xs outline-none"
                  aria-label="QR catalog link"
                />
                {data.mode === "local" && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Local preview QR codes carry your current hidden-game list. Generate a fresh QR
                    after changing availability.
                  </p>
                )}
              </div>
              {data.mode === "local" && (
                <div className="rounded-3xl border bg-card p-5 shadow-sm">
                  <div className="flex items-center gap-2">
                    <Smartphone className="size-5 text-primary" />
                    <h3 className="font-display text-lg font-bold">SMS fallback number</h3>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    In local preview, customers can send their request text to this number after
                    checkout. Cloud mode uses in-app notifications instead.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <input
                      value={contactInput}
                      onChange={(event) => setContactInput(event.target.value)}
                      placeholder="+213 6 00 00 00 00"
                      className={inputClass}
                      inputMode="tel"
                    />
                    <button
                      type="button"
                      onClick={() => void saveContact()}
                      className="shrink-0 rounded-2xl bg-primary px-4 font-semibold text-primary-foreground"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
              <div className="rounded-3xl border bg-card p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">How it works</h3>
                <ol className="mt-3 space-y-3 text-sm text-muted-foreground">
                  <li>
                    <strong className="text-foreground">1. Hide games</strong> you don't have in the
                    Library tab.
                  </li>
                  <li>
                    <strong className="text-foreground">2. Share this QR</strong> so customers see
                    PS5, PS4, PS3, PS2 and Xbox 360 folders.
                  </li>
                  <li>
                    <strong className="text-foreground">3. Scan each request</strong> in the Scan
                    request tab to save the customer’s details and selected games.
                  </li>
                </ol>
              </div>
            </div>
          </section>
        )}

        {tab === "scan" && (
          <RequestScanner
            catalogId={data.catalog.id}
            mode={data.mode}
            onSaved={(request) => {
              setData((current) =>
                current
                  ? {
                      ...current,
                      requests: current.requests.some((item) => item.id === request.id)
                        ? current.requests
                        : [request, ...current.requests],
                    }
                  : current,
              );
              setToast(request);
              setNotice("Customer request scanned and saved on this phone.");
            }}
          />
        )}

        {tab === "requests" && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">Customer requests</h2>
                <p className="text-sm text-muted-foreground">
                  Scanned customer requests stay here with their date, time, name, phone and game
                  names.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void enableNotifications()}
                disabled={
                  notificationPermission === "granted" || notificationPermission === "unsupported"
                }
                className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold hover:bg-accent disabled:opacity-60"
              >
                <BellRing className="size-4" />
                {notificationPermission === "granted"
                  ? "Notifications on"
                  : notificationPermission === "denied"
                    ? "Notifications blocked"
                    : "Enable notifications"}
              </button>
            </div>
            {data.requests.length === 0 ? (
              <EmptyState
                title="No requests yet"
                description="Scan a customer’s request QR code and their name, phone number and selected games will appear here."
                icon={<Bell className="size-6" />}
              />
            ) : (
              <ul className="space-y-3">
                {data.requests.map((request) => (
                  <li
                    key={request.id}
                    className={`rounded-3xl border bg-card p-5 shadow-sm ${request.status === "new" ? "border-primary/40" : ""}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${request.status === "new" ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
                          >
                            {request.status === "new" ? "NEW" : "READ"}
                          </span>
                          <p className="text-xs font-medium text-muted-foreground">
                            {formatDateTime(request.createdAt)}
                          </p>
                        </div>
                        <h3 className="mt-2 font-display text-lg font-bold">
                          {requestHeadline(request)}
                        </h3>
                        <a
                          href={`tel:${request.customerPhone.replace(/[^0-9+]/g, "")}`}
                          className="text-sm font-semibold text-primary hover:underline"
                        >
                          {request.customerPhone}
                        </a>
                      </div>
                      {request.status === "new" && (
                        <button
                          type="button"
                          onClick={() => void markRead(request)}
                          className="inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm font-semibold hover:bg-accent"
                        >
                          <Check className="size-4" /> Mark read
                        </button>
                      )}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {request.items.map((item) => (
                        <span
                          key={`${item.consoleId}:${item.gameTitle}`}
                          className="rounded-full bg-background px-3 py-1.5 text-xs font-medium"
                        >
                          <span className="font-bold uppercase text-primary">{item.consoleId}</span>{" "}
                          · {item.gameTitle}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "history" && (
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold">Daily history</h2>
              <p className="text-sm text-muted-foreground">
                Every request you received, grouped by day and saved on this phone.
              </p>
            </div>
            {history.length === 0 ? (
              <EmptyState
                title="No history yet"
                description="Scanned customer requests will appear here, day by day."
              />
            ) : (
              <ul className="space-y-3">
                {groupByDay(history).map((group) => {
                  const games = group.requests.reduce((n, r) => n + r.items.length, 0);
                  const isOpen = openDay === group.day;
                  return (
                    <li key={group.day} className="rounded-2xl border bg-card">
                      <button
                        type="button"
                        onClick={() => setOpenDay(isOpen ? null : group.day)}
                        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 text-left"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">
                            {new Date(`${group.day}T12:00:00`).toLocaleDateString(undefined, {
                              weekday: "long",
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {group.requests.length}{" "}
                            {group.requests.length === 1 ? "request" : "requests"} · {games}{" "}
                            {games === 1 ? "game" : "games"}
                          </span>
                        </span>
                        <span className="text-sm font-semibold text-primary">
                          {isOpen ? "Hide" : "View"}
                        </span>
                      </button>
                      {isOpen && (
                        <ul className="divide-y border-t">
                          {group.requests.map((r) => (
                            <li key={r.id} className="p-4 text-sm">
                              <p className="font-semibold">
                                {new Date(r.createdAt).toLocaleTimeString(undefined, {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                                · {r.customerName}
                              </p>
                              <a
                                href={`tel:${r.customerPhone.replace(/[^0-9+]/g, "")}`}
                                className="text-primary"
                              >
                                {r.customerPhone}
                              </a>
                              <p className="mt-1 text-muted-foreground">
                                {r.items.map((i) => i.gameTitle).join(", ")}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {tab === "admins" && (
          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
              <div className="flex items-center gap-2">
                <UserPlus className="size-5 text-primary" />
                <h2 className="font-display text-xl font-bold">Create admin account</h2>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                New admins get their own catalog, availability list and QR code.
              </p>
              {accountError && (
                <div className="mt-4">
                  <StatusBanner tone="error" onDismiss={() => setAccountError(null)}>
                    {accountError}
                  </StatusBanner>
                </div>
              )}
              {accountSuccess && (
                <div className="mt-4">
                  <StatusBanner tone="success" onDismiss={() => setAccountSuccess(null)}>
                    {accountSuccess}
                  </StatusBanner>
                </div>
              )}
              <form onSubmit={onCreateAccount} className="mt-5 space-y-4">
                <Field
                  label="Username"
                  htmlFor="new-admin-username"
                  hint="Lowercase letters, numbers, dots, dashes or underscores."
                >
                  <input
                    id="new-admin-username"
                    value={newUsername}
                    onChange={(event) => setNewUsername(event.target.value)}
                    autoCapitalize="none"
                    spellCheck={false}
                    className={inputClass}
                    placeholder="second-admin"
                    required
                  />
                </Field>
                <Field label="Display name" htmlFor="new-admin-display">
                  <input
                    id="new-admin-display"
                    value={newDisplayName}
                    onChange={(event) => setNewDisplayName(event.target.value)}
                    className={inputClass}
                    placeholder="Shop name"
                    required
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Password" htmlFor="new-admin-password">
                    <input
                      id="new-admin-password"
                      type="password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                      className={inputClass}
                      required
                    />
                  </Field>
                  <Field label="Confirm" htmlFor="new-admin-confirm">
                    <input
                      id="new-admin-confirm"
                      type="password"
                      value={newPasswordConfirm}
                      onChange={(event) => setNewPasswordConfirm(event.target.value)}
                      autoComplete="new-password"
                      className={inputClass}
                      required
                    />
                  </Field>
                </div>
                <button
                  type="submit"
                  disabled={accountBusy}
                  className="h-12 w-full rounded-2xl bg-primary font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {accountBusy ? "Creating…" : "Create admin"}
                </button>
              </form>
            </div>

            <div className="space-y-5">
              <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
                <div className="flex items-center gap-2">
                  <KeyRound className="size-5 text-primary" />
                  <h2 className="font-display text-xl font-bold">Change your password</h2>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Change your password before sharing the app widely.
                </p>
                {passwordError && (
                  <div className="mt-4">
                    <StatusBanner tone="error" onDismiss={() => setPasswordError(null)}>
                      {passwordError}
                    </StatusBanner>
                  </div>
                )}
                {passwordSuccess && (
                  <div className="mt-4">
                    <StatusBanner tone="success" onDismiss={() => setPasswordSuccess(null)}>
                      {passwordSuccess}
                    </StatusBanner>
                  </div>
                )}
                <form onSubmit={onChangePassword} className="mt-5 space-y-4">
                  {data.mode === "local" && (
                    <Field label="Current password" htmlFor="current-password">
                      <input
                        id="current-password"
                        type="password"
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        autoComplete="current-password"
                        className={inputClass}
                        required
                      />
                    </Field>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="New password" htmlFor="changed-password">
                      <input
                        id="changed-password"
                        type="password"
                        value={changedPassword}
                        onChange={(event) => setChangedPassword(event.target.value)}
                        autoComplete="new-password"
                        className={inputClass}
                        required
                      />
                    </Field>
                    <Field label="Confirm" htmlFor="changed-password-confirm">
                      <input
                        id="changed-password-confirm"
                        type="password"
                        value={changedPasswordConfirm}
                        onChange={(event) => setChangedPasswordConfirm(event.target.value)}
                        autoComplete="new-password"
                        className={inputClass}
                        required
                      />
                    </Field>
                  </div>
                  <button
                    type="submit"
                    disabled={passwordBusy}
                    className="h-12 w-full rounded-2xl border bg-background font-semibold hover:bg-accent disabled:opacity-60"
                  >
                    {passwordBusy ? "Saving…" : "Change password"}
                  </button>
                </form>
              </div>

              <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-5 text-primary" />
                  <h2 className="font-display text-xl font-bold">Admin accounts</h2>
                </div>
                <ul className="mt-4 space-y-2">
                  {data.admins.map((admin) => (
                    <li
                      key={admin.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border bg-background px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{admin.displayName}</p>
                        <p className="truncate text-xs text-muted-foreground">@{admin.username}</p>
                      </div>
                      {admin.username === data.profile.username && (
                        <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-bold text-accent-foreground">
                          You
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}
      </main>

      {toast && (
        <div className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-md sm:bottom-6 sm:left-auto sm:right-6 sm:mx-0">
          <div className="rounded-3xl border bg-card p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
                <BellRing className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold">{requestHeadline(toast)}</p>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                  {requestBody(toast)}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTab("requests");
                    setToast(null);
                  }}
                  className="mt-2 text-sm font-semibold text-primary hover:underline"
                >
                  View request
                </button>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${active ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"}`}
    >
      {icon}
      {label}
      {badge && badge > 0 ? (
        <span className="grid size-5 place-items-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
          {badge > 9 ? "9+" : badge}
        </span>
      ) : null}
    </button>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-16 rounded-2xl bg-white/15 px-3 py-2 backdrop-blur">
      <p className="font-display text-xl font-bold">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-primary-foreground/70">{label}</p>
    </div>
  );
}
