import type { CheckTarget, DataQualityResponse } from '@vm-web/shared';

type QualityItem = DataQualityResponse['items'][number];
type CheckItem = { target: CheckTarget; kind: string; fields?: QualityItem['fields'] };

const SECTION_OF: Readonly<Record<string, string>> = {
  'minor-without-guardian': 'h-guardians',
  'no-membership': 'h-no-membership',
  'invalid-email': 'field-email',
};

export function checkTarget(item: CheckItem): { query: { tab: string | null }; fragment: string | undefined } {
  const field = item.fields?.[0];
  return {
    query: { tab: item.target === 'master-data' ? null : item.target },
    fragment: field ? `field-${field}` : SECTION_OF[item.kind],
  };
}
