import { normalize } from './normalize';
import { levenshtein } from './levenshtein';

export interface MatchableKeyword {
  id: string;
  primaryTerm: string;
  variations: string[];
  fuzzyEnabled: boolean;
}

export type MatchKind = 'exact' | 'concat' | 'phrase' | 'plural' | 'fuzzy';

export interface MatchResult<K extends MatchableKeyword> {
  keyword: K;
  kind: MatchKind;

  distance: number;

  matchedToken: string;

  candidate: string;

  wholeMessage: boolean;
  coverage: number;

  tokenCount: number;
}

export function matchKeyword<K extends MatchableKeyword>(text: string, keywords: K[]): MatchResult<K> | null {
  const normText = normalize(text);
  if (!normText) return null;

  const realTokens = normText.split(' ');
  const tokenCount = realTokens.length;
  const concat = normText.replace(/\s+/g, '');
  const denominator = concat.length || 1;

  const tokens = new Set(realTokens);
  const hasConcat = Boolean(concat) && concat !== normText;
  if (hasConcat) tokens.add(concat);

  const build = (keyword: K, kind: MatchKind, distance: number, matchedToken: string, candidate: string): MatchResult<K> => ({
    keyword,
    kind,
    distance,
    matchedToken,
    candidate,
    wholeMessage: candidate === normText,
    coverage: Math.min(1, candidate.replace(/\s+/g, '').length / denominator),
    tokenCount
  });

  for (const kw of keywords) {
    const candidates = [kw.primaryTerm, ...kw.variations].map(normalize).filter(Boolean);
    if (candidates.includes(normText)) {
      return build(kw, tokenCount === 1 ? 'exact' : 'phrase', 0, normText, normText);
    }
    for (const cand of candidates) {
      const candTokens = cand.split(' ');

      if (candTokens.length > 1) {
        if (normText.includes(cand)) return build(kw, 'phrase', 0, cand, cand);
        continue;
      }

      if (tokens.has(cand)) {
        const kind: MatchKind = realTokens.includes(cand) ? 'exact' : 'concat';
        return build(kw, kind, 0, cand, cand);
      }

      if (kw.fuzzyEnabled) {
        if (tokens.has(cand + 's')) return build(kw, 'plural', 0, cand + 's', cand);
        if (cand.endsWith('s') && tokens.has(cand.slice(0, -1))) return build(kw, 'plural', 0, cand.slice(0, -1), cand);

        const maxDistance = cand.length >= 7 ? 2 : 1;
        for (const t of tokens) {
          if (Math.abs(t.length - cand.length) <= 2 && t.length >= 4) {
            const d = levenshtein(t, cand);
            if (d <= maxDistance) return build(kw, 'fuzzy', d, t, cand);
          }
        }
      }
    }
  }

  return null;
}
