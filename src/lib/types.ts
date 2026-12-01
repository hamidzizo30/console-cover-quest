import type { ConsoleId } from "./consoles";

export type HiddenMap = Record<ConsoleId, Set<string>>;
export type SerializedHiddenMap = Record<string, string[]>;

export type CartItem = {
  consoleId: ConsoleId;
  title: string;
  price?: number;
  cover?: string;
  year?: number;
  size?: number;
};

export type RequestItem = {
  consoleId: ConsoleId;
  gameTitle: string;
  cover?: string | null;
  year?: number | null;
};

export type AdminRequest = {
  id: string;
  customerName: string;
  customerPhone: string;
  status: "new" | "read";
  createdAt: string;
  items: RequestItem[];
};

export type AdminSummary = {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
};

export type AdminCatalog = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  mode: "cloud" | "local";
  contact: string;
};

export type AdminSnapshot = {
  profile: { id: string; username: string; displayName: string };
  catalog: AdminCatalog;
  exclusions: Array<{ consoleId: ConsoleId; gameKey: string }>;
  requests: AdminRequest[];
  admins: AdminSummary[];
};
