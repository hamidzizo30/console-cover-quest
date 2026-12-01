import { CONSOLE_IDS, isConsoleId, type ConsoleId, type Game } from './consoles';
import type { CartItem, HiddenMap } from './types';

export const DEFAULT_PRICES: Record<ConsoleId, number> = { ps2: 100, ps3: 200, xbox360: 200, ps4: 300, ps5: 800 };
export type GameOverride = { consoleId: ConsoleId; gameKey: string; size: number; price: number };
export function validGameValues(size: number, price: number): boolean {
  return Number.isFinite(size) && size > 0 && size <= 10000 && Number.isInteger(price) && price >= 0 && price <= 10000000;
}
export function parseOverrides(value: unknown): GameOverride[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row: unknown) => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Record<string, unknown>;
    if (typeof r['consoleId'] !== 'string' || !isConsoleId(r['consoleId']) || typeof r['gameKey'] !== 'string' || typeof r['size'] !== 'number' || typeof r['price'] !== 'number' || !validGameValues(r['size'], r['price'])) return [];
    return [{ consoleId: r['consoleId'], gameKey: r['gameKey'], size: r['size'], price: r['price'] }];
  });
}
export function applyGameValues(games: readonly Game[], consoleId: ConsoleId, overrides: readonly GameOverride[]): Game[] {
  const values = new Map(overrides.filter(o => o.consoleId === consoleId).map(o => [o.gameKey, o]));
  return games.map(game => {
    const value = values.get(game.title);
    return value ? { ...game, size: value.size, sizeSrc: 'admin', price: value.price } : { ...game, price: DEFAULT_PRICES[consoleId] };
  });
}
export function applyCatalogValues(games: Record<ConsoleId, Game[]>, overrides: readonly GameOverride[]): Record<ConsoleId, Game[]> {
  return Object.fromEntries(CONSOLE_IDS.map(id => [id, applyGameValues(games[id], id, overrides)])) as Record<ConsoleId, Game[]>;
}
export const formatPrice = (price: number) => `${price.toLocaleString('en-US')} DA`;
export const totalPrice = (items: ReadonlyArray<{ price?: number }>) => items.reduce((sum, item) => sum + (item.price ?? 0), 0);
export function reconcileCart(cart: readonly CartItem[], games: Record<ConsoleId, Game[]>, hidden: HiddenMap): CartItem[] {
  return cart.flatMap(item => {
    const game = games[item.consoleId].find(g => g.title === item.title);
    if (!game || hidden[item.consoleId].has(item.title)) return [];
    return [{ consoleId: item.consoleId, ...game }];
  });
}
export function readLocalOverrides(catalogId: string): GameOverride[] {
  try { return parseOverrides(JSON.parse(localStorage.getItem(`ccq:game-values:${catalogId}`) ?? '[]')); } catch { return []; }
}