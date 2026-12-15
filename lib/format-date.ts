export const APP_TIME_ZONE = 'America/Sao_Paulo';

export type DateInput = Date | string | number;

function asDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

const dateTimeShortFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIME_ZONE, dateStyle: 'short', timeStyle: 'short'
});
const dateTimeFullFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIME_ZONE, dateStyle: 'short', timeStyle: 'medium'
});
const dateFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIME_ZONE, dateStyle: 'short'
});

export function formatDateTime(value: DateInput): string {
  return dateTimeShortFmt.format(asDate(value));
}

export function formatDateTimeFull(value: DateInput): string {
  return dateTimeFullFmt.format(asDate(value));
}

export function formatDate(value: DateInput): string {
  return dateFmt.format(asDate(value));
}

const partsFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric', month: 'numeric', day: 'numeric',
  hour: '2-digit', hourCycle: 'h23', weekday: 'short'
});

function partOf(value: DateInput, type: Intl.DateTimeFormatPartTypes): string {
  return partsFmt.formatToParts(asDate(value)).find(p => p.type === type)?.value ?? '';
}

export function formatHourLabel(value: DateInput): string {
  return `${partOf(value, 'hour')}h`;
}

export function formatWeekdayLabel(value: DateInput): string {
  return partOf(value, 'weekday').replace('.', '');
}

export function formatDayMonthLabel(value: DateInput): string {
  return `${Number(partOf(value, 'day'))}/${Number(partOf(value, 'month'))}`;
}
