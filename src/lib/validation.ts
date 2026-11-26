import { isConsoleId, type ConsoleId } from "./consoles";

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,31}$/;
export const PHONE_PATTERN = /^[0-9+() .-]+$/;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(normalizeUsername(value));
}

export function isValidPassword(value: string): boolean {
  return value.length >= 4 && value.length <= 100;
}

export function isValidDisplayName(value: string): boolean {
  const length = value.trim().length;
  return length >= 2 && length <= 100;
}

export function isValidCustomerName(value: string): boolean {
  const length = value.trim().length;
  return length >= 2 && length <= 100;
}

export function isValidCustomerPhone(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 5 && trimmed.length <= 30 && PHONE_PATTERN.test(trimmed);
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function parseConsoleId(value: string | null | undefined): ConsoleId | null {
  return value && isConsoleId(value) ? value : null;
}

export function catalogTitle(displayName: string): string {
  const clean = displayName.trim().replace(/\s+/g, " ");
  const base = `${clean || "Admin"}'s Game Shelf`;
  return base.slice(0, 100);
}

export function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (!message) return fallback;
    if (/missing supabase|service role|backend|configuration/i.test(message)) {
      return "Cloud setup is not available yet. Local preview mode is ready to use.";
    }
    if (/failed to fetch|network|load failed/i.test(message)) {
      return "Could not reach the cloud. Local preview mode is ready to use.";
    }
    return message.length > 180 ? fallback : message;
  }
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}
