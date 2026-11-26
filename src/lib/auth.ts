import { sha256Hex } from "./crypto";
import { normalizeUsername } from "./validation";

export const PREINSTALLED_USERNAME = "djamal";
export const PREINSTALLED_PASSWORD = "0102";
export const AUTH_EMAIL_DOMAIN = "console-cover-quest.local";

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

/**
 * Supabase Auth normally requires at least six characters, while the shop wants
 * short PIN-style admin passwords such as 0102. We derive a long, stable secret
 * before handing it to Supabase; the short password is never stored as the auth
 * password itself.
 */
export async function authPassword(username: string, password: string): Promise<string> {
  return sha256Hex(`console-cover-quest:v2:${normalizeUsername(username)}:${password}`);
}

export async function localPasswordHash(
  username: string,
  password: string,
  salt: string,
): Promise<string> {
  return sha256Hex(
    `console-cover-quest:local:v2:${salt}:${normalizeUsername(username)}:${password}`,
  );
}
