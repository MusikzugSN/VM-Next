import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX, API_ROUTES, IMPORT_LIMITS } from '@vm-web/shared';
import type { IncomingMessage } from 'node:http';

const JSON_BODY_LIMIT = '100kb';
const IMPORT_BODY_LIMIT = IMPORT_LIMITS.requestBytes;

const IMPORT_PATHS = new Set([
  `${API_PREFIX}/${API_ROUTES.scores.base}/${API_ROUTES.scores.importScores.path}`,
  `${API_PREFIX}/${API_ROUTES.memberImport.base}/${API_ROUTES.memberImport.upload.path}`,
]);

function isJson(req: IncomingMessage): boolean {
  return /^application\/(.+\+)?json\b/i.test(req.headers['content-type'] ?? '');
}

function isImport(req: IncomingMessage): boolean {
  return IMPORT_PATHS.has((req.url ?? '').split('?')[0]);
}

export function useBodyParsers(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: IMPORT_BODY_LIMIT, type: (req: IncomingMessage) => isJson(req) && isImport(req) });
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: JSON_BODY_LIMIT, extended: true });
}
