export interface ImportTable {
  columns: string[];
  rows: string[][];
}

export function toImportTable(columns: readonly string[], rows: readonly (readonly string[])[]): ImportTable {
  const names = columns.map((name, i) => name.trim() || `Spalte ${i + 1}`);
  return {
    columns: names,
    rows: rows.map((row) => names.map((_, i) => (row[i] ?? '').trim())).filter((row) => row.some((cell) => cell !== '')),
  };
}

export function parseImportDate(value: string): string | null | 'invalid' {
  const text = value.trim();
  if (!text) return null;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  let [y, m, d] = match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
  if (!match) {
    match = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/.exec(text);
    if (!match) return 'invalid';
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
    if (match[3].length === 2) y += y > Number(String(new Date().getFullYear()).slice(2)) ? 1900 : 2000;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return 'invalid';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
