import { Controller, Get, Inject, Param, Res, StreamableFile } from '@nestjs/common';
import { API_ROUTES, PRINT_MEDIA_HEADER, PRINT_SIDES_HEADER, printJobDocumentParamsSchema, type PrintJobDocumentParams } from '@vm-web/shared';
import type { Response } from 'express';
import { RequirePrintToken } from '../access/decorators';
import { pdfFile } from '../common/files/download-names';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { PrintService } from './print.service';

const PRINT = API_ROUTES.print;

@RequirePrintToken()
@Controller(PRINT.base)
export class PrintJobController {
  constructor(@Inject(PrintService) private readonly print: PrintService) {}

  @Get(PRINT.printJobDocument.path)
  async printJobDocument(
    @Param(new Zod(printJobDocumentParamsSchema)) p: PrintJobDocumentParams,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.print.document(p.token, p.index);
    res.setHeader(PRINT_SIDES_HEADER, file.sides);
    res.setHeader(PRINT_MEDIA_HEADER, file.media);
    res.setHeader('Cache-Control', 'no-store');
    return pdfFile(Buffer.from(file.bytes), 'inline', file.fileName);
  }
}
