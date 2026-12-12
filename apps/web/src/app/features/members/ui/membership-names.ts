import type { MembershipDetail } from '@vm-web/shared';

export function familyName(names: readonly string[]): string {
  const last = names.map((name) => name.trim().split(/\s+/).at(-1) ?? '').filter(Boolean);
  return [...new Set(last)].join(' / ');
}

export function visibleNames(membership: MembershipDetail): string[] {
  return membership.persons.flatMap((p) => (p.visible ? [p.name] : []));
}

export function membershipTitle(membership: MembershipDetail): string {
  return `${membership.model.name} ${familyName(visibleNames(membership))}`.trim();
}
