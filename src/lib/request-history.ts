import type { AdminRequest } from "./types";

const HISTORY_KEY = "ccq:request-history:v1";

export function readHistory(): AdminRequest[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? (value as AdminRequest[]) : [];
  } catch {
    return [];
  }
}

/** Merge requests into the on-device history (deduplicated by id, newest first). */
export function addToHistory(requests: readonly AdminRequest[]): AdminRequest[] {
  const map = new Map(readHistory().map((r) => [r.id, r]));
  for (const r of requests) if (!map.has(r.id)) map.set(r.id, r);
  const list = [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 2000)));
    } catch {
      // storage unavailable
    }
  }
  return list;
}

/** Group requests by local calendar day (YYYY-MM-DD), newest day first. */
export function groupByDay(
  requests: readonly AdminRequest[],
): Array<{ day: string; requests: AdminRequest[] }> {
  const groups = new Map<string, AdminRequest[]>();
  for (const r of requests) {
    const d = new Date(r.createdAt);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const list = groups.get(day) ?? [];
    list.push(r);
    groups.set(day, list);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, list]) => ({ day, requests: list }));
}
