import type { ConsentDecision } from '@vm-web/shared';

export interface LatestConsent {
  memberId: string;
  consentTypeId: string;
  decision: ConsentDecision;
}

export function membersWithConsent(memberIds: readonly string[], typeIds: readonly string[], latest: readonly LatestConsent[]): Set<string> {
  if (typeIds.length === 0) return new Set();
  const granted = new Set(latest.filter((c) => c.decision === 'granted').map((c) => `${c.memberId}/${c.consentTypeId}`));
  return new Set(memberIds.filter((memberId) => typeIds.every((typeId) => granted.has(`${memberId}/${typeId}`))));
}
