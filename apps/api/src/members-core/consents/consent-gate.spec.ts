import { membersWithConsent, type LatestConsent } from './consent-gate';

describe('membersWithConsent (V-21)', () => {
  const latest: LatestConsent[] = [
    { memberId: 'anna', consentTypeId: 'photo', decision: 'granted' },
    { memberId: 'ben', consentTypeId: 'photo', decision: 'revoked' },
    { memberId: 'anna', consentTypeId: 'press', decision: 'granted' },
  ];

  it('allows members whose latest decision is granted', () => {
    expect([...membersWithConsent(['anna', 'ben'], ['photo'], latest)]).toEqual(['anna']);
  });

  it('treats a missing decision like a no', () => {
    expect([...membersWithConsent(['carla'], ['photo'], latest)]).toEqual([]);
  });

  it('needs every type with the effect', () => {
    expect([...membersWithConsent(['anna', 'ben'], ['photo', 'press'], latest)]).toEqual(['anna']);
    expect([...membersWithConsent(['anna'], ['photo', 'video'], latest)]).toEqual([]);
  });

  it('allows nobody when no type has the effect', () => {
    expect([...membersWithConsent(['anna'], [], latest)]).toEqual([]);
  });
});
