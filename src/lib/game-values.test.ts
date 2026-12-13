import { describe, expect, it } from 'vitest';
import { applyCatalogValues, applyGameValues, DEFAULT_PRICES, parseOverrides, reconcileCart, totalPrice, validGameValues } from './game-values';
import { emptyHiddenMap } from './game-data';
import { buildShareParam, parseShareParam } from './share';
import type { ConsoleId, Game } from './consoles';

describe('console default prices', () => {
  it('prices PS2 games at 100 DA', () => expect(DEFAULT_PRICES.ps2).toBe(100));
  it('prices PS3 games at 200 DA', () => expect(DEFAULT_PRICES.ps3).toBe(200));
  it('prices Xbox 360 games at 200 DA', () => expect(DEFAULT_PRICES.xbox360).toBe(200));
  it('prices PS4 games at 300 DA', () => expect(DEFAULT_PRICES.ps4).toBe(300));
  it('prices PS5 games at 500 DA', () => expect(DEFAULT_PRICES.ps5).toBe(500));
  it('applies 500 DA to PS5 games and totals selected games', () => {
    const priced = applyGameValues([{ title: 'Returnal' }, { title: 'Demon’s Souls' }], 'ps5', []);
    expect(priced.map(game => game.price)).toEqual([500, 500]);
    expect(totalPrice(priced)).toBe(1000);
  });
});
const games: Record<ConsoleId, Game[]> = { ps2: [], ps3: [], xbox360: [], ps4: [{ title: 'Sifu', size: 22 }, { title: 'Just Cause 3', size: 40 }], ps5: [] };
const override = { consoleId: 'ps4', gameKey: 'Sifu', size: 35.5, price: 450 } as const;
describe('individual game values', () => {
  it('changes only the chosen game and console without mutating source metadata', () => {
    expect(applyGameValues(games.ps4, 'ps4', [override])).toEqual([{ title: 'Sifu', size: 35.5, sizeSrc: 'admin', price: 450 }, { title: 'Just Cause 3', size: 40, price: 300 }]);
    expect(games.ps4[0]?.size).toBe(22);
    expect(applyGameValues(games.ps4, 'ps5', [override])[0]?.price).toBe(500);
  });
  it('carries local admin edits through a share QR payload', () => {
    const param = buildShareParam({ catalogId: 'local-shop', title: 'Shop', ownerName: 'Admin', contact: '', hiddenByConsole: emptyHiddenMap(), gamesByConsole: games, overrides: [override] });
    const values = parseOverrides(parseShareParam(param).overrides);
    expect(applyCatalogValues(games, values).ps4[0]?.price).toBe(450);
    expect(applyCatalogValues(games, values).ps4[0]?.size).toBe(35.5);
  });
  it('refreshes saved cart values and removes PS4 titles no longer in the curated catalog', () => {
    const cart = reconcileCart([{ consoleId: 'ps4', title: 'Sifu', price: 300, size: 22 }, { consoleId: 'ps4', title: 'Removed game' }], applyCatalogValues(games, [override]), emptyHiddenMap());
    expect(cart).toHaveLength(1);
    expect(cart[0]?.size).toBe(35.5);
    expect(totalPrice(cart)).toBe(450);
  });
  it('sums default and individually changed prices', () => expect(totalPrice(applyGameValues(games.ps4, 'ps4', [override]))).toBe(750));
  it('rejects invalid storage and prices while accepting a free game', () => {
    expect(validGameValues(0, 300)).toBe(false);
    expect(validGameValues(20, -1)).toBe(false);
    expect(validGameValues(20, 1.5)).toBe(false);
    expect(validGameValues(20, 0)).toBe(true);
  });
});