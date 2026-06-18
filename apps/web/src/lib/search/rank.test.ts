import { describe, expect, it } from 'vitest';
import { rankResults, scoreHit, type RankableHit } from './rank';

const hit = (name: string, href = `/${name}`, keywords: string[] = []): RankableHit => ({
  name,
  href,
  keywords,
});

describe('scoreHit', () => {
  it('ranks exact > prefix > substring > keyword', () => {
    const q = 'report';
    const exact = scoreHit(hit('report'), { q });
    const prefix = scoreHit(hit('reports'), { q });
    const substring = scoreHit(hit('my report list'), { q });
    const keyword = scoreHit(hit('informes', '/x', ['report']), { q });

    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(substring);
    expect(substring).toBeGreaterThan(keyword);
    expect(keyword).toBeGreaterThan(0);
  });

  it('returns 0 when a term is present and nothing matches', () => {
    expect(scoreHit(hit('beneficiaries'), { q: 'zzz' })).toBe(0);
  });

  it('treats every hit as eligible when the term is empty', () => {
    expect(scoreHit(hit('anything'), { q: '' })).toBeGreaterThan(0);
  });

  it('applies recency and frequency boosts without crossing match classes', () => {
    const q = 'doc';
    const plain = scoreHit(hit('documents', '/dms'), { q });
    const recent = scoreHit(hit('documents', '/dms'), { q, recents: new Set(['/dms']) });
    const frequent = scoreHit(hit('documents', '/dms'), { q, freq: { '/dms': 3 } });

    expect(recent).toBeGreaterThan(plain);
    expect(frequent).toBeGreaterThan(plain);

    // A prefix match must always beat a substring match even when the substring
    // one is recent + frequent (boosts are bounded below the band gap).
    const boostedSubstring = scoreHit(hit('my doc', '/x'), {
      q,
      recents: new Set(['/x']),
      freq: { '/x': 99 },
    });
    const plainPrefix = scoreHit(hit('documents', '/y'), { q });
    expect(plainPrefix).toBeGreaterThan(boostedSubstring);
  });
});

describe('rankResults', () => {
  it('drops non-matches and sorts by descending score', () => {
    const out = rankResults(
      [hit('beneficiaries'), hit('reports'), hit('report')],
      { q: 'report' },
    );
    expect(out.map((h) => h.name)).toEqual(['report', 'reports']);
  });

  it('is a stable sort: equal scores keep input order', () => {
    const out = rankResults([hit('alpha'), hit('beta'), hit('gamma')], { q: '' });
    expect(out.map((h) => h.name)).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('floats recent items up among otherwise-equal empty-query hits', () => {
    const out = rankResults([hit('a', '/a'), hit('b', '/b'), hit('c', '/c')], {
      q: '',
      recents: new Set(['/c']),
    });
    expect(out[0]?.href).toBe('/c');
  });
});
