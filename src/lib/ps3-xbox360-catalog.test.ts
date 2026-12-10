import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ps2 from '../../public/data/ps2.json';
import ps3 from '../../public/data/ps3.json';
import xbox360 from '../../public/data/xbox360.json';

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

describe.each([
  ['ps2', ps2],
  ['ps3', ps3],
  ['xbox360', xbox360],
] as const)('curated %s list', (id, catalog) => {
  it('contains exactly the uploaded titles with duplicates collapsed', () => {
    const titles = readFileSync(`catalog-source/${id}-games.txt`, 'utf8').split('\n').map(t => t.trim()).filter(Boolean);
    expect(new Set(catalog.map(game => normalize(game.title)))).toEqual(new Set(titles.map(normalize)));
    expect(catalog.length).toBe(new Set(titles.map(normalize)).size);
  });
});
