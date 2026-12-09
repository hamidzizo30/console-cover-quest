import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import catalog from '../../public/data/ps4.json';

describe('curated PS4 list', () => {
  it('contains exactly the uploaded titles with duplicate titles collapsed', () => {
    const titles = readFileSync('catalog-source/ps4-games.md', 'utf8').split('\n').flatMap(line => {
      const match = /^\d+\. (.+)/.exec(line);
      return match?.[1] ? [match[1].trim()] : [];
    });
    const normalize = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const unique = new Map(titles.map(title => [normalize(title), title]));
    expect(catalog).toHaveLength(200);
    expect(new Set(catalog.map(game => normalize(game.title)))).toEqual(new Set(unique.keys()));
  });
});