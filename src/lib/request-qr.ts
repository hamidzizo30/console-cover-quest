import type { ConsoleId } from "./consoles";
import type { AdminRequest } from "./types";
import { isValidCustomerName, isValidCustomerPhone } from "./validation";

const PREFIX = "GS1.";
export const MAX_REQUEST_QR_LENGTH = 2400;

const CONSOLE_CODES: Record<ConsoleId, string> = {
  ps5: "5",
  ps4: "4",
  ps3: "3",
  ps2: "2",
  xbox360: "x",
};
const CODE_CONSOLES: Record<string, ConsoleId> = {
  "5": "ps5",
  "4": "ps4",
  "3": "ps3",
  "2": "ps2",
  x: "xbox360",
};

type RequestQrPayload = {
  v: 1;
  i: string;
  c: string;
  n: string;
  p: string;
  d: string;
  g: Array<[string, string]>;
};

export type DecodedRequestQr = {
  catalogId: string;
  request: AdminRequest;
};

export function encodeRequestQr(request: AdminRequest, catalogId: string): string {
  if (!isValidCustomerName(request.customerName)) throw new Error("Enter a valid customer name");
  if (!isValidCustomerPhone(request.customerPhone)) throw new Error("Enter a valid phone number");
  if (request.items.length < 1 || request.items.length > 50) {
    throw new Error("Select between 1 and 50 games");
  }
  const payload: RequestQrPayload = {
    v: 1,
    i: request.id,
    c: catalogId,
    n: request.customerName.trim(),
    p: request.customerPhone.trim(),
    d: request.createdAt,
    g: request.items.map((item) => [CONSOLE_CODES[item.consoleId], item.gameTitle]),
  };
  const encoded = PREFIX + JSON.stringify(payload);
  if (encoded.length > MAX_REQUEST_QR_LENGTH) {
    throw new Error("This request is too large for one QR code. Remove some games and try again.");
  }
  return encoded;
}

export function decodeRequestQr(rawCode: string): DecodedRequestQr {
  const code = rawCode.trim();
  if (!code.startsWith(PREFIX)) throw new Error("This is not a Game Shelf request QR code");
  let value: unknown;
  try {
    value = JSON.parse(code.slice(PREFIX.length));
  } catch {
    throw new Error("The request QR code is incomplete or damaged");
  }
  if (typeof value !== "object" || value === null) throw new Error("Invalid request QR code");
  const row = value as Record<string, unknown>;
  const id = row["i"];
  const catalogId = row["c"];
  const customerName = row["n"];
  const customerPhone = row["p"];
  const createdAt = row["d"];
  const rawGames = row["g"];
  if (
    row["v"] !== 1 ||
    typeof id !== "string" ||
    !id ||
    id.length > 80 ||
    typeof catalogId !== "string" ||
    !catalogId ||
    catalogId.length > 100 ||
    typeof customerName !== "string" ||
    !isValidCustomerName(customerName) ||
    typeof customerPhone !== "string" ||
    !isValidCustomerPhone(customerPhone) ||
    typeof createdAt !== "string" ||
    Number.isNaN(new Date(createdAt).getTime()) ||
    !Array.isArray(rawGames) ||
    rawGames.length < 1 ||
    rawGames.length > 50
  ) {
    throw new Error("The request QR code contains invalid information");
  }
  const items: AdminRequest["items"] = [];
  const seen = new Set<string>();
  for (const rawGame of rawGames) {
    if (!Array.isArray(rawGame) || rawGame.length !== 2) {
      throw new Error("The request QR code contains an invalid game");
    }
    const [rawConsole, rawTitle] = rawGame as unknown[];
    if (typeof rawConsole !== "string" || typeof rawTitle !== "string") {
      throw new Error("The request QR code contains an invalid game");
    }
    const consoleId = CODE_CONSOLES[rawConsole];
    const gameTitle = rawTitle.trim();
    if (!consoleId || !gameTitle || gameTitle.length > 250) {
      throw new Error("The request QR code contains an invalid game");
    }
    const key = `${consoleId}:${gameTitle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ consoleId, gameTitle });
  }
  return {
    catalogId,
    request: {
      id,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      createdAt,
      status: "new",
      items,
    },
  };
}
