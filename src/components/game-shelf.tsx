import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Folder,
  Gamepad2,
  ShoppingCart,
  X,
} from "lucide-react";

import { coverUrl, type ConsoleDefinition, type Game } from "@/lib/consoles";
import { cn } from "@/lib/utils";

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
        <Gamepad2 className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p
          className={cn("font-display font-bold tracking-tight", compact ? "text-base" : "text-lg")}
        >
          Game Shelf
        </p>
        {!compact && <p className="text-xs text-muted-foreground">Console Cover Quest</p>}
      </div>
    </div>
  );
}

export function GameCover({
  game,
  big = false,
  className,
}: {
  game: Game;
  big?: boolean;
  className?: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [game.cover]);
  return (
    <div className={cn("aspect-[3/4] overflow-hidden rounded-md bg-muted shadow-sm", className)}>
      {game.cover && !imageFailed ? (
        <img
          src={coverUrl(game.cover, big ? "t_cover_big_2x" : "t_cover_big")}
          alt={`${game.title} cover`}
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <div className="grid size-full place-items-center bg-brand-soft p-2 text-center">
          <div>
            <Gamepad2 className="mx-auto mb-2 size-6 text-primary/70" aria-hidden="true" />
            <p
              className={cn(
                "line-clamp-3 font-semibold text-accent-foreground",
                big ? "text-sm" : "text-[11px] leading-tight",
              )}
            >
              {game.title}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition active:scale-[0.98]",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-card text-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

export function AgeFilter({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <div role="group" aria-label="Filter by age">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Age rating
      </p>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Chip active={value == null} onClick={() => onChange(null)}>
          All ages
        </Chip>
        {[3, 10, 18, 21].map((age) => (
          <Chip key={age} active={value === age} onClick={() => onChange(age)}>
            +{age}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function StatusBanner({
  tone = "info",
  children,
  onDismiss,
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const tones = {
    info: "border-primary/20 bg-brand-soft text-accent-foreground",
    success: "border-emerald-500/20 bg-emerald-50 text-emerald-900",
    warning: "border-amber-500/20 bg-amber-50 text-amber-900",
    error: "border-destructive/20 bg-destructive/5 text-destructive",
  } as const;
  return (
    <div
      className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", tones[tone])}
      role="status"
    >
      {tone === "error" || tone === "warning" ? (
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      )}
      <div className="flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="opacity-60 hover:opacity-100"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-foreground/45 backdrop-blur-[2px] sm:items-center sm:justify-center"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border bg-card p-5 shadow-2xl sm:max-w-lg sm:rounded-3xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-full bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>
        {children}
        {footer && <div className="mt-5">{footer}</div>}
      </div>
    </div>
  );
}

export function ConsoleFolderCard({
  console,
  availableCount,
  hiddenCount,
  onClick,
  loading = false,
}: {
  console: ConsoleDefinition;
  availableCount: number;
  hiddenCount: number;
  onClick: () => void;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full rounded-3xl border bg-card p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
    >
      <div className="flex items-center gap-4">
        <span
          className={cn(
            "grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-primary",
            console.accent,
          )}
        >
          <Folder className="size-7" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold">{console.name}</p>
          <p className="truncate text-xs text-muted-foreground">{console.maker}</p>
          <p className="mt-1 text-sm font-medium">
            {loading ? "Loading games…" : `${availableCount.toLocaleString()} available`}
            {hiddenCount > 0 && (
              <span className="text-muted-foreground"> · {hiddenCount} hidden</span>
            )}
          </p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
      </div>
    </button>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "h-12 w-full rounded-2xl border border-input bg-background px-4 text-base outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20";

export function CartBar({
  count,
  onOpen,
  onClear,
}: {
  count: number;
  onOpen: () => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <button
          type="button"
          onClick={onClear}
          className="grid size-11 place-items-center rounded-full bg-secondary text-muted-foreground"
          aria-label="Clear selected games"
        >
          <X className="size-5" />
        </button>
        <button
          type="button"
          onClick={onOpen}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-semibold text-primary-foreground shadow-sm"
        >
          <ShoppingCart className="size-5" />
          Review {count} {count === 1 ? "game" : "games"}
        </button>
      </div>
    </div>
  );
}

export function LoadingScreen({ label = "Loading Game Shelf…" }: { label?: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-6">
      <div className="text-center">
        <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
        <p className="text-sm text-muted-foreground">{label}</p>
      </div>
    </main>
  );
}

export function EmptyState({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-dashed bg-card/50 px-6 py-10 text-center">
      <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-brand-soft text-primary">
        {icon ?? <Gamepad2 className="size-6" />}
      </div>
      <p className="font-display font-bold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
