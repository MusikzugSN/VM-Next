import type { VersionState } from '@vm-web/shared';

export interface Versioned {
  readonly validFrom: string;
}

export class VersionResolver<T extends Versioned> {
  private readonly ascending: readonly T[];

  constructor(versions: readonly T[]) {
    this.ascending = [...versions].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  }

  at(date: string): T | undefined {
    let found: T | undefined;
    for (const version of this.ascending) {
      if (version.validFrom > date) break;
      found = version;
    }
    return found;
  }

  atOrEarliest(date: string): T | undefined {
    return this.at(date) ?? this.ascending[0];
  }

  before(date: string): T | undefined {
    return [...this.ascending].reverse().find((v) => v.validFrom < date);
  }

  stateOf(version: T, today: string): VersionState {
    if (version.validFrom > today) return 'planned';
    return this.at(today) === version ? 'current' : 'superseded';
  }
}
