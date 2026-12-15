import { formatDayMonthLabel, formatHourLabel, formatWeekdayLabel } from '@/lib/format-date';

export type RangeKey = '24h' | '7d' | '30d' | '90d';

const RANGES: Record<RangeKey, { label: string; hours: number; bucketHours: number; bucketLabel: (d: Date) => string }> = {
  '24h': { label: '24h', hours: 24, bucketHours: 1, bucketLabel: formatHourLabel },
  '7d':  { label: '7d',  hours: 24 * 7,  bucketHours: 24, bucketLabel: formatWeekdayLabel },
  '30d': { label: '30d', hours: 24 * 30, bucketHours: 24, bucketLabel: formatDayMonthLabel },
  '90d': { label: '90d', hours: 24 * 90, bucketHours: 24 * 3, bucketLabel: formatDayMonthLabel }
};

export function parseRange(value: string | undefined) {
  const key: RangeKey = (value && value in RANGES) ? value as RangeKey : '24h';
  const cfg = RANGES[key];
  return {
    key,
    label: cfg.label,
    hours: cfg.hours,
    bucketHours: cfg.bucketHours,
    bucketLabel: cfg.bucketLabel,
    since: new Date(Date.now() - cfg.hours * 3600 * 1000)
  };
}

export const RANGE_KEYS: RangeKey[] = ['24h', '7d', '30d', '90d'];
