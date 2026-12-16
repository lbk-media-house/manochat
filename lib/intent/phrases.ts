import { normalize } from '@/lib/matching/normalize';

export function reviewLines(value: string): string[] {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

export function validReviewPhrases(value: string): boolean {
  const lines = reviewLines(value);
  return lines.length <= 50 && lines.every(line => line.length <= 120 && Boolean(normalize(line)));
}
