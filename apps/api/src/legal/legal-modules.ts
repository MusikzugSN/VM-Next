import type { LegalModuleKey } from '@vm-web/shared';
import type { AcceptedLegalTemplate } from '../db/schema';
import { MODULES_SLOT } from './legal-templates';

interface LegalModuleState {
  membersInUse: boolean;
  onlineApplication: boolean;
  accountingInUse: boolean;
  claimMails: boolean;
}

export interface LegalModule {
  key: LegalModuleKey;
  hasSection: boolean;
  isActive(state: LegalModuleState): boolean;
}

export const LEGAL_MODULES: readonly LegalModule[] = [
  { key: 'base', hasSection: false, isActive: () => true },
  { key: 'library', hasSection: true, isActive: () => true },
  { key: 'print-service', hasSection: true, isActive: () => true },
  { key: 'members', hasSection: true, isActive: (s) => s.membersInUse || s.onlineApplication },
  { key: 'accounting', hasSection: true, isActive: (s) => s.accountingInUse },
  { key: 'notifications', hasSection: true, isActive: (s) => s.claimMails },
];

export function activeModules(state: LegalModuleState): LegalModuleKey[] {
  return LEGAL_MODULES.filter((m) => m.isActive(state)).map((m) => m.key);
}

export function composePrivacyTemplate(template: AcceptedLegalTemplate, active: readonly LegalModuleKey[]): string {
  const sections = LEGAL_MODULES.filter((m) => m.hasSection && active.includes(m.key))
    .map((m) => (template.modules[m.key] ?? '').trim())
    .filter(Boolean)
    .map((s) => `${s}\n\n`)
    .join('');
  return template.main.replace(MODULES_SLOT, sections);
}
