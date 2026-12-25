export interface AccountDay {
  accountId: string;
  day: string;
  followers: number | null;
  newFollowers: number | null;
}

/** 2026-12-05 vira 5/12. */
export const shortDay = (day: string) => Number(day.slice(8)) + '/' + Number(day.slice(5, 7));

/** Total atual, variação observada e novos seguidores de uma conta no período. Os dias chegam em ordem. */
export function summarizeDays(days: AccountDay[]) {
  const totals = days.filter(day => day.followers !== null);
  const gains = days.filter(day => day.newFollowers !== null);
  const [first, last] = [totals[0], totals.at(-1)];
  return {
    followers: last?.followers ?? null,
    // Um único dia não mostra variação.
    change: totals.length > 1 ? last!.followers! - first.followers! : null,
    since: totals.length > 1 ? first.day : null,
    newFollowers: gains.length ? gains.reduce((sum, day) => sum + day.newFollowers!, 0) : null,
    gainDays: gains.length
  };
}

const add = (values: (number | null)[]) => {
  const known = values.filter(value => value !== null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
};

export function combine(list: ReturnType<typeof summarizeDays>[]) {
  return { followers: add(list.map(item => item.followers)), change: add(list.map(item => item.change)) };
}

/** Marcas redondas que cobrem os valores, para o eixo. */
export function axisTicks(min: number, max: number) {
  const span = Math.max(max - min, 2);
  const power = 10 ** Math.floor(Math.log10(span / 2));
  const step = Math.max(1, [1, 2, 5, 10].map(n => n * power).find(n => span / n <= 3) ?? 10 * power);
  const start = Math.floor(min / step) * step;
  const ticks = [start];
  while (ticks.at(-1)! < max || ticks.length < 2) ticks.push(ticks.at(-1)! + step);
  return ticks;
}
