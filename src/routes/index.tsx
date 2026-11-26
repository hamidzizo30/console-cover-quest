import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, LockKeyhole, QrCode, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { BrandLockup, Field, inputClass, StatusBanner } from "@/components/game-shelf";
import {
  authPassword,
  PREINSTALLED_PASSWORD,
  PREINSTALLED_USERNAME,
  usernameToEmail,
} from "@/lib/auth";
import {
  clearLocalSession,
  ensureLocalSeed,
  getLocalSession,
  LOCAL_MODE_KEY,
  setLocalSession,
  verifyLocalAdmin,
} from "@/lib/local-data";
import {
  friendlyError,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
} from "@/lib/validation";
import { supabase } from "@/integrations/supabase/client";
import { bootstrapFirstAdmin, getAdminSnapshot } from "@/functions/admin.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Admin sign in — Game Shelf" },
      {
        name: "description",
        content: "Secure admin sign-in for Game Shelf catalogs, QR codes and game requests.",
      },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: "Admin sign in — Game Shelf" },
      { property: "og:description", content: "Manage your shared console game shelf." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLoginPage,
});

type SetupMode = "checking" | "cloud" | "local";

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.toLowerCase();
  return String(error).toLowerCase();
}

function isBackendUnavailable(error: unknown): boolean {
  const message = errorMessage(error);
  return /missing supabase|service role|configuration|failed to fetch|network|load failed|server function|500|404|not available|unavailable/i.test(
    message,
  );
}

function AdminLoginPage() {
  const navigate = useNavigate();
  const [setupMode, setSetupMode] = useState<SetupMode>("checking");
  const [setupNote, setSetupNote] = useState<string | null>(null);
  const [username, setUsername] = useState("Djamal");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLocalSession, setHasLocalSession] = useState(false);

  useEffect(() => {
    let alive = true;
    const prepare = async () => {
      await ensureLocalSeed();
      if (!alive) return;
      setHasLocalSession(Boolean(getLocalSession()));
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session && alive) {
          window.localStorage.setItem(LOCAL_MODE_KEY, "cloud");
          await navigate({ to: "/admin", replace: true });
          return;
        }
      } catch {
        // The local preview account is still available when Auth is unreachable.
      }
      try {
        await bootstrapFirstAdmin();
        if (alive) setSetupMode("cloud");
      } catch (cause) {
        if (!alive) return;
        setSetupMode("local");
        setSetupNote(
          "Cloud setup is unavailable, so local preview mode is ready. Djamal / 0102 still works here.",
        );
      }
    };
    void prepare();
    return () => {
      alive = false;
    };
  }, [navigate]);

  async function signInLocally(name: string, pin: string) {
    const verified = await verifyLocalAdmin(name, pin);
    if (!verified) throw new Error("Incorrect username or password");
    setLocalSession({ username: verified.account.username, catalogId: verified.account.catalogId });
    await navigate({ to: "/admin" });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const name = normalizeUsername(username);
    if (!isValidUsername(name)) {
      setError("Use 2–32 lowercase letters, numbers, dots, dashes or underscores.");
      return;
    }
    if (!isValidPassword(password)) {
      setError("Password must be at least 4 characters.");
      return;
    }
    setBusy(true);
    try {
      if (setupMode === "cloud") {
        try {
          await bootstrapFirstAdmin();
          const secret = await authPassword(name, password);
          const { error: signInError } = await supabase.auth.signInWithPassword({
            email: usernameToEmail(name),
            password: secret,
          });
          if (signInError) throw signInError;
          await getAdminSnapshot();
          clearLocalSession();
          window.localStorage.setItem(LOCAL_MODE_KEY, "cloud");
          await navigate({ to: "/admin" });
          return;
        } catch (cause) {
          if (!isBackendUnavailable(cause)) throw cause;
          setSetupMode("local");
          setSetupNote(
            "Cloud setup is unavailable, so local preview mode is ready. Djamal / 0102 still works here.",
          );
        }
      }
      await signInLocally(name, password);
    } catch (cause) {
      setError(friendlyError(cause, "Could not sign in. Check your username and password."));
    } finally {
      setBusy(false);
    }
  }

  function usePreinstalled() {
    setUsername(PREINSTALLED_USERNAME);
    setPassword(PREINSTALLED_PASSWORD);
    setShowPassword(true);
    setError(null);
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto grid min-h-screen max-w-6xl lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden overflow-hidden bg-primary px-12 py-14 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -right-24 -top-24 size-80 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute -bottom-32 -left-20 size-96 rounded-full bg-cyan-300/20 blur-3xl" />
          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-medium">
              <Sparkles className="size-4" /> Admin workspace
            </div>
            <h1 className="mt-10 max-w-lg font-display text-5xl font-bold leading-[1.05] tracking-tight">
              Your game shelf, ready to share.
            </h1>
            <p className="mt-5 max-w-lg text-lg text-primary-foreground/80">
              Hide games you don't have, create a QR code for your shop, and receive customer game
              requests with the date, time and game names.
            </p>
          </div>
          <div className="relative grid gap-3 sm:grid-cols-3">
            <HeroPoint
              icon={<ShieldCheck className="size-5" />}
              title="Private admin"
              text="Username + password"
            />
            <HeroPoint
              icon={<QrCode className="size-5" />}
              title="One QR each"
              text="No customer login"
            />
            <HeroPoint
              icon={<LockKeyhole className="size-5" />}
              title="Your catalog"
              text="Only available games"
            />
          </div>
        </section>

        <section className="flex items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-md">
            <BrandLockup />
            <div className="mt-10 rounded-[2rem] border bg-card p-6 shadow-xl shadow-primary/5 sm:p-8">
              <div className="mb-6 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-primary">Admin access</p>
                  <h2 className="mt-1 font-display text-2xl font-bold">Sign in to manage games</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Use your username, not an email address.
                  </p>
                </div>
                <ModeBadge mode={setupMode} />
              </div>

              {setupNote && (
                <div className="mb-4">
                  <StatusBanner tone="warning">{setupNote}</StatusBanner>
                </div>
              )}
              {hasLocalSession && (
                <div className="mb-4">
                  <StatusBanner tone="info">
                    You have a local admin session.{" "}
                    <button
                      type="button"
                      className="font-semibold underline"
                      onClick={() => void navigate({ to: "/admin" })}
                    >
                      Open dashboard
                    </button>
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

              <form onSubmit={onSubmit} className="space-y-4">
                <Field label="Username" htmlFor="admin-username">
                  <input
                    id="admin-username"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    className={inputClass}
                    placeholder="Djamal"
                    required
                  />
                </Field>
                <Field label="Password" htmlFor="admin-password">
                  <div className="relative">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className={`${inputClass} pr-12`}
                      placeholder="••••"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((current) => !current)}
                      className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </Field>
                <button
                  type="submit"
                  disabled={busy || setupMode === "checking"}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60"
                >
                  {busy ? "Signing in…" : "Sign in"}
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>

              <div className="mt-5 rounded-2xl border border-dashed bg-background/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Preinstalled account
                </p>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="font-mono text-sm font-semibold">
                    {PREINSTALLED_USERNAME} <span className="text-muted-foreground">/</span>{" "}
                    {PREINSTALLED_PASSWORD}
                  </p>
                  <button
                    type="button"
                    onClick={usePreinstalled}
                    className="rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold hover:bg-accent"
                  >
                    Use it
                  </button>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Create more admin accounts and change this password after signing in.
                </p>
              </div>
            </div>
            <p className="mt-5 text-center text-xs text-muted-foreground">
              Customers open a QR catalog link directly — they never see this sign-in screen.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}

function ModeBadge({ mode }: { mode: SetupMode }) {
  const label =
    mode === "checking" ? "Preparing…" : mode === "cloud" ? "Cloud sync" : "Local preview";
  return (
    <span className="shrink-0 rounded-full border bg-background px-3 py-1 text-xs font-semibold text-muted-foreground">
      {label}
    </span>
  );
}

function HeroPoint({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
      <div className="mb-3 grid size-9 place-items-center rounded-xl bg-white/15">{icon}</div>
      <p className="font-display text-sm font-bold">{title}</p>
      <p className="mt-0.5 text-xs text-primary-foreground/70">{text}</p>
    </div>
  );
}
