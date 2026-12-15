import { Module } from '@nestjs/common';
import { MeModule } from '../me/me.module';
import { PrintRulesModule } from '../print-rules/print-rules.module';
import { DownloadsController } from './downloads.controller';
import { DownloadsRepository } from './downloads.repository';
import { DownloadsService } from './downloads.service';
import { OutputService } from './output.service';
import { PrintJobController } from './print-job.controller';
import { PrintController } from './print.controller';
import { PrintService } from './print.service';

@Module({
  imports: [MeModule, PrintRulesModule],
  controllers: [DownloadsController, PrintController, PrintJobController],
  providers: [DownloadsRepository, OutputService, DownloadsService, PrintService],
})
export class DownloadsModule {}
