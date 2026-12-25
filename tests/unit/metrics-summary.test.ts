import { expect, it } from 'vitest';
import { axisTicks, combine, shortDay, summarizeDays } from '@/lib/metrics-summary';

const day = (n: number, followers: number | null, newFollowers: number | null = null) =>
  ({ accountId: 'a', day: '2026-12-0' + n, followers, newFollowers });

it('separa a variação observada de quem passou a seguir', () => {
  expect(summarizeDays([day(1, null, 5), day(2, 100, 8), day(3, null, 0), day(4, 97)]))
    .toEqual({ followers: 97, change: -3, since: '2026-12-02', newFollowers: 13, gainDays: 3 });
});

it('mostra o dia sem depender do fuso de quem abre', () => {
  expect(shortDay('2026-12-05')).toBe('5/12');
});

it('não inventa variação nem zero sem dados', () => {
  expect(summarizeDays([])).toEqual({ followers: null, change: null, since: null, newFollowers: null, gainDays: 0 });
  expect(summarizeDays([day(1, 10)])).toMatchObject({ followers: 10, change: null });
  expect(combine([summarizeDays([]), summarizeDays([day(1, 10), day(2, 12)])])).toEqual({ followers: 12, change: 2 });
  expect(combine([])).toEqual({ followers: null, change: null });
});

it.each([[0, 0], [5, 5], [1200, 1213], [97, 103], [0, 1], [999_000, 1_004_500], [12, 48_000]])('o eixo cobre de %i a %i com poucas marcas inteiras', (min, max) => {
  const ticks = axisTicks(min, max);
  expect(ticks[0]).toBeLessThanOrEqual(min);
  expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
  expect(ticks.length).toBeGreaterThanOrEqual(2);
  expect(ticks.length).toBeLessThanOrEqual(5);
  expect(ticks.every(Number.isInteger)).toBe(true);
});
