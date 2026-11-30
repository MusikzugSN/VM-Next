import { ageOn, type StatusRef, type StatuteContent } from '@vm-web/shared';

export function statusRef(content: StatuteContent, key: string): StatusRef {
  return {
    key,
    name: content.statuses.find((s) => s.key === key)?.name ?? key,
  };
}

export function exitReasonRef(content: StatuteContent, key: string): StatusRef {
  return {
    key,
    name: content.exitReasons.find((r) => r.key === key)?.name ?? key,
  };
}

export function selectableStatuses(content: StatuteContent, exitedKey: string): StatusRef[] {
  return content.statuses.filter((s) => s.key !== exitedKey).map((s) => ({ key: s.key, name: s.name }));
}

export function ageOrNull(birthDate: string | null, today: string): number | null {
  return birthDate ? ageOn(birthDate, today) : null;
}

export function fullName(person: { firstName: string; lastName: string }): string {
  return `${person.firstName} ${person.lastName}`;
}
