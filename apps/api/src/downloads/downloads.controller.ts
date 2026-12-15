import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, StreamableFile } from '@nestjs/common';
import {
  API_ROUTES,
  eventParamsSchema,
  folderParamsSchema,
  selectionZipBodySchema,
  sheetParamsSchema,
  sheetPdfQuerySchema,
  zipQuerySchema,
  type SelectionZipBody,
  type SheetPdfQuery,
  type ZipQuery,
} from '@vm-web/shared';
import type { Readable } from 'node:stream';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequireMember } from '../access/decorators';
import { contentDisposition, pdfFile } from '../common/files/download-names';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { DownloadsService } from './downloads.service';

const ME = API_ROUTES.me;
const zipFile = (body: Readable, fileName: string) =>
  new StreamableFile(body, { type: 'application/zip', disposition: contentDisposition('attachment', fileName) });

@RequireMember()
@Controller(ME.base)
export class DownloadsController {
  constructor(@Inject(DownloadsService) private readonly downloads: DownloadsService) {}

  @Get(ME.sheetPdf.path)
  async sheetPdf(
    @CurrentAccess() access: AccessContext,
    @Param(new Zod(sheetParamsSchema)) p: { sheetId: string },
    @Query(new Zod(sheetPdfQuerySchema)) q: SheetPdfQuery,
  ): Promise<StreamableFile> {
    const file = await this.downloads.sheet(access, p.sheetId, q.folderId);
    return pdfFile(file.body, q.disposition, file.fileName);
  }

  @Get(ME.folderZip.path)
  async folderZip(
    @CurrentAccess() access: AccessContext,
    @Param(new Zod(folderParamsSchema)) p: { folderId: string },
    @Query(new Zod(zipQuerySchema)) q: ZipQuery,
  ): Promise<StreamableFile> {
    const file = await this.downloads.zip(access, { kind: 'folder', folderId: p.folderId }, q.voiceId, q.substitutes);
    return zipFile(file.body, file.fileName);
  }

  @Get(ME.eventZip.path)
  async eventZip(
    @CurrentAccess() access: AccessContext,
    @Param(new Zod(eventParamsSchema)) p: { eventId: string },
    @Query(new Zod(zipQuerySchema)) q: ZipQuery,
  ): Promise<StreamableFile> {
    const file = await this.downloads.zip(access, { kind: 'event', eventId: p.eventId }, q.voiceId, q.substitutes);
    return zipFile(file.body, file.fileName);
  }

  @Post(ME.selectionZip.path)
  @HttpCode(200)
  async selectionZip(@CurrentAccess() access: AccessContext, @Body(new Zod(selectionZipBodySchema)) body: SelectionZipBody): Promise<StreamableFile> {
    const file = await this.downloads.zip(
      access,
      { kind: 'selection', scoreIds: body.scoreIds, folderId: body.folderId, eventId: body.eventId },
      body.voiceIds,
      body.substitutes,
    );
    return zipFile(file.body, file.fileName);
  }
}
