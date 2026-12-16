import { normalize, normalizeForIntent } from './normalize';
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
  term: string;
  kind: MatchKind;
  distance: number;
  matchedToken: string;
  candidate: string;
  wholeMessage: boolean;
  symbolMismatch: boolean;
  coverage: number;
  tokenCount: number;
}

const priority = { exact: 4, phrase: 4, concat: 3, plural: 2, fuzzy: 1 };

function moreSpecific<K extends MatchableKeyword>(match: MatchResult<K>, best: MatchResult<K>): boolean {
  if (priority[match.kind] !== priority[best.kind]) return priority[match.kind] > priority[best.kind];
  if (match.distance !== best.distance) return match.distance < best.distance;
  return match.candidate.length > best.candidate.length;
}

export function matchKeyword<K extends MatchableKeyword>(text: string, keywords: K[]): MatchResult<K> | null {
  const normText = normalize(text);
  if (!normText || !keywords.length) return null;

  const literal = normalizeForIntent(text);
  const words = normText.split(' ');
  const tokens = new Set(words);
  const concat = words.join('');
  if (words.length > 1) tokens.add(concat);
  const padded = ' ' + normText + ' ';
  let best: MatchResult<K> | null = null;

  for (const keyword of keywords) {
    for (const term of [keyword.primaryTerm, ...keyword.variations]) {
      const candidate = normalize(term);
      if (!candidate) continue;

      const build = (kind: MatchKind, matchedToken = candidate, distance = 0): MatchResult<K> => {
        const wholeMessage = candidate === normText && normalizeForIntent(term) === literal;
        return {
          keyword, term, kind, distance, matchedToken, candidate, wholeMessage,
          symbolMismatch: candidate === normText && !wholeMessage,
          coverage: Math.min(1, candidate.replace(/ /g, '').length / concat.length),
          tokenCount: words.length
        };
      };

      let match: MatchResult<K> | null = null;
      if (candidate.includes(' ')) {
        if (padded.includes(' ' + candidate + ' ')) match = build('phrase');
      } else if (tokens.has(candidate)) {
        match = build(words.length > 1 && candidate === concat ? 'concat' : 'exact');
      } else if (keyword.fuzzyEnabled && (!best || priority[best.kind] <= priority.plural)) {
        if (tokens.has(candidate + 's')) {
          match = build('plural', candidate + 's');
        } else if (candidate.endsWith('s') && tokens.has(candidate.slice(0, -1))) {
          match = build('plural', candidate.slice(0, -1));
        } else if (!best || best.kind === 'fuzzy') {
          const maxDistance = candidate.length >= 7 ? 2 : 1;
          for (const token of tokens) {
            if (token.length < 4 || Math.abs(token.length - candidate.length) > maxDistance) continue;
            const distance = levenshtein(token, candidate);
            if (distance <= maxDistance && (!match || distance < match.distance)) match = build('fuzzy', token, distance);
          }
        }
      }

      if (!match) continue;
      if (match.wholeMessage) return match;
      if (!best || moreSpecific(match, best)) best = match;
    }
  }
  return best;
}
