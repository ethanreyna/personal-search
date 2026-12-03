// Week grouping for the TWC log. Dates are plain ISO dates (YYYY-MM-DD) and
// all math is done in UTC so the time zone never moves a day.

const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, n: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
}

/** The first day of the week holding `iso`. weekStartsOn: 0 = Sunday ... 6 = Saturday. */
export function weekStart(iso: string, weekStartsOn = 0): string {
  const d = toDate(iso);
  const back = (d.getUTCDay() - weekStartsOn + 7) % 7;
  return addDays(iso, -back);
}

/** Every week start from the one holding `from` through the one holding `to`. */
export function weeksBetween(from: string, to: string, weekStartsOn = 0): string[] {
  const out: string[] = [];
  const last = weekStart(to, weekStartsOn);
  for (let w = weekStart(from, weekStartsOn); w <= last; w = addDays(w, 7)) out.push(w);
  return out;
}

/** The calendar date of an instant, in Texas. */
export function texasDate(instant: string | Date): string {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(d);
}

export const todayInTexas = () => texasDate(new Date());

/** "Nov 30 – Dec 6, 2026" */
export function weekLabel(start: string): string {
  const end = addDays(start, 6);
  const f = (iso: string, opts: Intl.DateTimeFormatOptions) => toDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${f(start, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })} – ${f(end, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

export function shortDate(iso: string): string {
  return toDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: '2-digit', day: '2-digit', year: 'numeric' });
}
