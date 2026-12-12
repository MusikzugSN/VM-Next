export type Parsed<T> = { ok: true; value: T } | { ok: false };

export function parseEuroCents(text: string): Parsed<number | null> {
  const cleaned = text.replace(/€/g, '').replace(/\s/g, '');
  if (cleaned === '') return { ok: true, value: null };
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(cleaned)) return { ok: false };
  const [euros, cents = ''] = cleaned.replace(/\./g, '').split(',');
  return { ok: true, value: Number(euros) * 100 + Number(cents.padEnd(2, '0')) };
}

export function euroInput(cents: number | null): string {
  if (cents === null) return '';
  const euros = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(euros) : `${euros},${String(rest).padStart(2, '0')}`;
}

export function parseDayMonth(text: string): Parsed<string | null> {
  const cleaned = text.trim().replace(/\.$/, '');
  if (cleaned === '') return { ok: true, value: null };
  const match = /^(\d{1,2})\.(\d{1,2})$/.exec(cleaned);
  if (!match) return { ok: false };
  const day = Number(match[1]);
  const month = Number(match[2]);
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!days || day < 1 || day > days) return { ok: false };
  return { ok: true, value: `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

export function dayMonthInput(monthDay: string | null): string {
  if (!monthDay) return '';
  const [month, day] = monthDay.split('-');
  return `${day}.${month}.`;
}
