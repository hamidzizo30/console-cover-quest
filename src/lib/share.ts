import { BASE_PATH } from "./base";
import { CONSOLE_IDS, isConsoleId, type ConsoleId, type Game } from "./consoles";
import { stableId } from "./crypto";
import { emptyHiddenMap, type HiddenMap } from "./game-data";

type HiddenEncoding = {
  c: number;
  n: number;
  m: "d" | "b";
  d: string;
  s: string;
};

export type SharePayload = {
  v: 1;
  c: string;
  t: string;
  o: string;
  p: string;
  h: Record<string, HiddenEncoding>;
};

export type ShareInput = {
  catalogId: string;
  title: string;
  ownerName: string;
  contact: string;
  hiddenByConsole: HiddenMap;
  gamesByConsole: Record<ConsoleId, Game[]>;
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const size = 0x8000;
  for (let i = 0; i < bytes.length; i += size) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + size)));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const base64 = padded + "=".repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function jsonToParam(value: SharePayload): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function paramToJson(value: string): unknown {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value))) as unknown;
}

function signatureForGames(games: readonly Game[]): string {
  return stableId("s", games.map((game) => game.title).join("\u0001"));
}

function encodeVarintDeltas(sortedIndices: readonly number[]): Uint8Array {
  const bytes: number[] = [];
  let previous = 0;
  for (const index of sortedIndices) {
    let delta = index - previous;
    while (delta >= 0x80) {
      bytes.push((delta & 0x7f) | 0x80);
      delta >>>= 7;
    }
    bytes.push(delta);
    previous = index;
  }
  return new Uint8Array(bytes);
}

function decodeVarintDeltas(bytes: Uint8Array, count: number): number[] {
  const out: number[] = [];
  let index = 0;
  let offset = 0;
  while (out.length < count) {
    let delta = 0;
    let shift = 0;
    let keepReading = true;
    while (keepReading) {
      const byte = bytes[offset];
      if (byte === undefined) throw new Error("This QR code is incomplete");
      delta += (byte & 0x7f) * 2 ** shift;
      keepReading = (byte & 0x80) !== 0;
      offset += 1;
      shift += 7;
      if (shift > 35) throw new Error("This QR code is invalid");
    }
    index += delta;
    out.push(index);
  }
  return out;
}

function encodeBitset(sortedIndices: readonly number[], total: number): Uint8Array {
  const bits = new Uint8Array(Math.ceil(total / 8));
  for (const index of sortedIndices)
    bits[index >> 3] = (bits[index >> 3] ?? 0) | (1 << (index & 7));
  return bits;
}

function decodeBitset(bits: Uint8Array, total: number): number[] {
  const out: number[] = [];
  for (let index = 0; index < total; index += 1) {
    const byte = bits[index >> 3] ?? 0;
    if ((byte & (1 << (index & 7))) !== 0) out.push(index);
  }
  return out;
}

function encodeHidden(indices: number[], games: readonly Game[]): HiddenEncoding {
  const sorted = [...new Set(indices)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < games.length)
    .sort((a, b) => a - b);
  const deltaBytes = encodeVarintDeltas(sorted);
  const bitBytes = encodeBitset(sorted, games.length);
  const useBitset = bitBytes.length < deltaBytes.length;
  return {
    c: games.length,
    n: sorted.length,
    m: useBitset ? "b" : "d",
    d: bytesToBase64Url(useBitset ? bitBytes : deltaBytes),
    s: signatureForGames(games),
  };
}

function decodeHidden(entry: HiddenEncoding): number[] {
  const bytes = base64UrlToBytes(entry.d);
  const indices =
    entry.m === "b" ? decodeBitset(bytes, entry.c) : decodeVarintDeltas(bytes, entry.n);
  return indices
    .filter((index) => Number.isInteger(index) && index >= 0 && index < entry.c)
    .slice(0, entry.n);
}

export function buildShareParam(input: ShareInput): string {
  const hidden: Record<string, HiddenEncoding> = {};
  for (const consoleId of CONSOLE_IDS) {
    const games = input.gamesByConsole[consoleId] ?? [];
    const hiddenTitles = input.hiddenByConsole[consoleId] ?? new Set<string>();
    const indices: number[] = [];
    games.forEach((game, index) => {
      if (hiddenTitles.has(game.title)) indices.push(index);
    });
    if (indices.length > 0) hidden[consoleId] = encodeHidden(indices, games);
  }
  return jsonToParam({
    v: 1,
    c: input.catalogId,
    t: input.title.slice(0, 100),
    o: input.ownerName.slice(0, 100),
    p: input.contact.slice(0, 30),
    h: hidden,
  });
}

export function parseShareParam(param: string): SharePayload {
  const value = paramToJson(param) as Partial<SharePayload> | null;
  if (
    !value ||
    value.v !== 1 ||
    typeof value.c !== "string" ||
    typeof value.t !== "string" ||
    typeof value.o !== "string" ||
    typeof value.p !== "string" ||
    typeof value.h !== "object" ||
    value.h === null
  ) {
    throw new Error("This QR code is not a valid Game Shelf catalog");
  }
  return value as SharePayload;
}

export function hiddenMapFromShare(
  payload: SharePayload,
  gamesByConsole: Record<ConsoleId, Game[]>,
): HiddenMap {
  const hidden = emptyHiddenMap();
  for (const [consoleId, entry] of Object.entries(payload.h)) {
    if (!isConsoleId(consoleId) || !entry || typeof entry.d !== "string") continue;
    const games = gamesByConsole[consoleId] ?? [];
    if (entry.s && entry.s !== signatureForGames(games)) {
      throw new Error("The game library changed. Ask the admin to generate a new QR code.");
    }
    for (const index of decodeHidden(entry)) {
      const game = games[index];
      if (game) hidden[consoleId].add(game.title);
    }
  }
  return hidden;
}

export function shareUrlForBase(
  origin: string,
  basePath: string,
  catalogId: string,
  shareParam?: string,
): string {
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const params = new URLSearchParams();
  if (shareParam) params.set("share", shareParam);
  else params.set("source", "qr");
  const path = `/c/${encodeURIComponent(catalogId)}`;

  if (normalizedBase === "/") {
    const url = new URL(path, origin);
    url.search = params.toString();
    return url.toString();
  }

  // Hash history stores the route (including the router basepath) after "#".
  // The browser stays on the static Pages index.html shell.
  const url = new URL(normalizedBase, origin);
  url.search = "";
  url.hash = `${normalizedBase.replace(/\/$/, "")}${path}?${params.toString()}`;
  return url.toString();
}

export function shareUrl(origin: string, catalogId: string, shareParam?: string): string {
  return shareUrlForBase(origin, BASE_PATH, catalogId, shareParam);
}
