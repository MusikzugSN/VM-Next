import { Inject, Injectable, Logger } from '@nestjs/common';
import { downloadFileName, type SubstituteMode } from '@vm-web/shared';
import { ZipArchive } from 'archiver';
import { once } from 'node:events';
import type { Readable } from 'node:stream';
import type { AccessContext } from '../access/access-context';
import { sheetFileName, uniqueNames } from '../common/files/download-names';
import { ProblemException } from '../common/problem-details/problem.exception';
import { MeRepository } from '../me/me.repository';
import { FILE_STORAGE, type IFileStorage } from '../storage/file-storage';
import { DownloadsRepository } from './downloads.repository';
import { OutputService, type OutputPlan, type OutputScope } from './output.service';
import { readOrNotFound } from '../storage/read-or-not-found';

interface FileResult {
  body: Readable;
  fileName: string;
}

@Injectable()
export class DownloadsService {
  private readonly logger = new Logger('Downloads');

  constructor(
    @Inject(DownloadsRepository) private readonly repo: DownloadsRepository,
    @Inject(MeRepository) private readonly me: MeRepository,
    @Inject(OutputService) private readonly output: OutputService,
    @Inject(FILE_STORAGE) private readonly storage: IFileStorage,
  ) {}

  async sheet(access: AccessContext, sheetId: string, folderId: string | undefined): Promise<FileResult> {
    const row = await this.repo.sheetWithNames(sheetId);
    const ensembleIds = access.memberEnsembleIds();
    if (!row || !(await this.me.visibleScore(ensembleIds, row.scoreId))) throw ProblemException.notFound();

    let number: string | null = null;
    if (folderId) {
      if (!(await this.me.folder(ensembleIds, folderId))) throw ProblemException.notFound();
      number = await this.me.folderNumber(folderId, row.scoreId);
    }
    return { body: await this.read(row.fileKey), fileName: sheetFileName({ number, title: row.title, voice: row.voice }) };
  }

  async zip(access: AccessContext, scope: OutputScope, voiceIds: readonly string[], substitutes: SubstituteMode): Promise<FileResult> {
    const plan = await this.output.plan(access, 'download', scope, { kind: 'chosen', voiceIds }, substitutes);
    const names = uniqueNames(
      plan.documents.map((d) =>
        sheetFileName({
          number: d.number,
          title: d.title,
          voice: d.sheet.voice.name,
        }),
      ),
    );
    const archive = new ZipArchive({ store: true });

    void (async () => {
      try {
        for (const [i, doc] of plan.documents.entries()) {
          const stream = await this.storage.read(doc.fileKey).catch(() => null);
          if (!stream) {
            this.logger.error(`Sheet ${doc.sheet.sheetId}: file ${doc.fileKey} missing, left out of the ZIP`);
            continue;
          }
          archive.append(stream, { name: names[i] });
          await once(archive, 'entry');
        }
        await archive.finalize();
      } catch (error) {
        archive.destroy(error as Error);
      }
    })();

    return { body: archive, fileName: downloadFileName(outputName(plan), 'zip') };
  }

  private async read(fileKey: string): Promise<Readable> {
    return readOrNotFound(this.storage, fileKey, this.logger, `File ${fileKey} missing in storage`);
  }
}

function outputName(plan: OutputPlan): string {
  const voiceNames = plan.activeVoices.map((v) => v.name).join(', ');
  return voiceNames ? `${plan.name} – ${voiceNames}` : plan.name;
}
