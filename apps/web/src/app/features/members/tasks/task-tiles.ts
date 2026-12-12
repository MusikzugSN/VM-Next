import {
  APP_ROUTES,
  DATA_QUALITY_KINDS,
  VIOLATION_GROUPS,
  type AppPath,
  type ChecksSummaryResponse,
} from "@vm-web/shared";

export type TaskTileKey =
  "requests" | "violations" | "data-quality" | "deadlines" | "honors" | "forms";
export type TaskTone = "error" | "warning" | null;

export interface TaskPart {
  readonly key: string;
  readonly count: number;
  readonly tone: TaskTone;
}

export interface TaskTile {
  readonly key: TaskTileKey;
  readonly path: AppPath;
  readonly icon: string;
  readonly total: number;
  readonly parts: readonly TaskPart[];
  readonly more: number;
}

const MAX_PARTS = 3;

function tile(
  key: TaskTileKey,
  path: AppPath,
  icon: string,
  parts: readonly TaskPart[],
  total?: number,
): TaskTile {
  const open = parts.filter((p) => p.count > 0);
  return {
    key,
    path,
    icon,
    total: total ?? open.reduce((sum, p) => sum + p.count, 0),
    parts: open.slice(0, MAX_PARTS),
    more: Math.max(0, open.length - MAX_PARTS),
  };
}

export function taskTiles(summary: ChecksSummaryResponse): TaskTile[] {
  const r = APP_ROUTES.members;
  const tiles: TaskTile[] = [];
  const { requests, violations, dataQuality, deadlines, honors, forms } =
    summary;
  if (requests) {
    const parts: TaskPart[] = [];
    if (requests.applications !== null)
      parts.push({
        key: "requests.applications",
        count: requests.applications,
        tone: null,
      });
    if (requests.changes !== null)
      parts.push({
        key: "requests.changes",
        count: requests.changes,
        tone: null,
      });
    tiles.push(tile("requests", r.taskRequests, "lucideInbox", parts));
  }
  if (violations) {
    const parts = VIOLATION_GROUPS.map((g) => ({
      key: `violations.${g}`,
      count:
        violations[g].current +
        (violations.active ? violations[g].upcoming : 0),
      tone: violations[g].current > 0 ? ("error" as const) : null,
    }));
    tiles.push(tile("violations", r.taskViolations, "lucideScale", parts));
  }
  if (dataQuality) {
    const parts = DATA_QUALITY_KINDS.map((k) => ({
      key: `data-quality.${k}`,
      count: dataQuality[k],
      tone: k === "minor-without-guardian" ? ("error" as const) : null,
    }));
    tiles.push(
      tile(
        "data-quality",
        r.taskDataQuality,
        "lucideDatabase",
        [...parts].sort((a, b) => b.count - a.count),
      ),
    );
  }
  if (deadlines) {
    tiles.push(
      tile("deadlines", r.taskDeadlines, "lucideHourglass", [
        { key: "deadlines.expired", count: deadlines.expired, tone: "error" },
        {
          key: "deadlines.expiring",
          count: deadlines.expiring,
          tone: "warning",
        },
      ]),
    );
  }
  if (honors) {
    tiles.push(
      tile(
        "honors",
        r.taskHonors,
        "lucideAward",
        [
          { key: "honors.due", count: honors.due, tone: null },
          {
            key: "honors.withoutConsent",
            count: honors.withoutConsent,
            tone: "warning",
          },
          { key: "honors.proposals", count: honors.proposals, tone: null },
        ],
        honors.due + honors.proposals,
      ),
    );
  }
  if (forms) {
    tiles.push(
      tile("forms", r.taskForms, "lucideFileText", [
        { key: "forms.expired", count: forms.expired, tone: "error" },
        { key: "forms.open", count: forms.open, tone: null },
      ]),
    );
  }
  return tiles;
}
