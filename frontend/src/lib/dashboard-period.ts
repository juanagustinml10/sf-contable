export const periodOptions = [['today', 'Hoy'], ['week', 'Esta semana'], ['month', 'Este mes'], ['previous', 'Mes anterior'], ['year', 'Este año'], ['custom', 'Período personalizado']] as const;
const iso = (date: Date) => date.toISOString().slice(0, 10);
// Calendar boundaries use the same UTC date convention as financial API dates.
export function periodDates(key: string, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = new Date(today), to = new Date(today);
  if (key === 'week') from.setUTCDate(from.getUTCDate() - (from.getUTCDay() + 6) % 7);
  if (key === 'month') from.setUTCDate(1);
  if (key === 'previous') { from.setUTCDate(1); to.setTime(from.getTime() - 86400000); from.setUTCMonth(from.getUTCMonth() - 1); }
  if (key === 'year') { from.setUTCMonth(0, 1); }
  return { from: iso(from), to: iso(to) };
}
