import { Module } from '@nestjs/common';
import { ChecksModule } from '../checks/checks.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';

@Module({
  imports: [MemberSettingsModule, ChecksModule],
  controllers: [ReportsController],
  providers: [ReportsService, ReportsRepository],
})
export class ReportsModule {}
