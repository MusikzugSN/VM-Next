import type { CategoryDirection, Sphere } from '@vm-web/shared';

type Seeds = readonly (readonly [name: string, direction: CategoryDirection, sphere: Sphere])[];

export const DEFAULT_ACCOUNTING_CATEGORIES: Seeds = [
  ['Mitgliedsbeiträge', 'income', 'ideal'],
  ['Spenden', 'income', 'ideal'],
  ['Zuschüsse', 'income', 'ideal'],
  ['Zinsen und Mieteinnahmen', 'income', 'assets'],
  ['Eintrittsgelder', 'income', 'purpose'],
  ['Unterrichtsgebühren', 'income', 'purpose'],
  ['Auftrittshonorare', 'income', 'purpose'],
  ['Bewirtung', 'income', 'business'],
  ['Werbung und Sponsoring', 'income', 'business'],
  ['Verbandsbeiträge', 'expense', 'ideal'],
  ['Versicherungen', 'expense', 'ideal'],
  ['Ehrungen und Geschenke', 'expense', 'ideal'],
  ['Büro und Verwaltung', 'expense', 'ideal'],
  ['Kontoführung', 'expense', 'ideal'],
  ['Noten', 'expense', 'purpose'],
  ['Instrumente und Zubehör', 'expense', 'purpose'],
  ['Dirigat und Ausbildung', 'expense', 'purpose'],
  ['Raummiete', 'expense', 'purpose'],
  ['GEMA', 'expense', 'purpose'],
  ['Wareneinkauf Bewirtung', 'expense', 'business'],
];
