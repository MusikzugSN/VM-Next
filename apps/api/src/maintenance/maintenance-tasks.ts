export const MAINTENANCE_ORDER = [
  'membersReduced',
  'changeRequestsApplied',
  'auditEntriesPruned',
  'formPdfsRemoved',
  'unconfirmedApplicationsRemoved',
  'mailRecipientsAnonymized',
  'stalledImportsReleased',
  'claimIbansCleared',
] as const;

export type MaintenanceTaskName = (typeof MAINTENANCE_ORDER)[number];

export type MaintenanceTask = (today: string) => Promise<number>;

export interface MaintenanceResult {
  results: Partial<Record<MaintenanceTaskName, number>>;
  failed: MaintenanceTaskName[];
}
