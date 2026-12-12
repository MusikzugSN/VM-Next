export interface QualificationTemplate {
  name: string;
  category: string;
  expires: boolean;
  validityMonths: number | null;
  reminderMonths: number | null;
}

const lifelong = (name: string, category: string): QualificationTemplate => ({ name, category, expires: false, validityMonths: null, reminderMonths: null });

export const DEFAULT_QUALIFICATION_TYPES: readonly QualificationTemplate[] = [
  lifelong('D1 (Bronze)', 'Leistungsabzeichen'),
  lifelong('D2 (Silber)', 'Leistungsabzeichen'),
  lifelong('D3 (Gold)', 'Leistungsabzeichen'),
  { name: 'Juleica', category: 'Jugendarbeit', expires: true, validityMonths: 36, reminderMonths: 3 },
  lifelong('Dirigentenlehrgang', 'Leitung'),
  lifelong('Registerführung', 'Leitung'),
  { name: 'Erste Hilfe', category: 'Sicherheit', expires: true, validityMonths: 24, reminderMonths: 2 },
];
