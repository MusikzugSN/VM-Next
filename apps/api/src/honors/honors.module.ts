import { Module } from '@nestjs/common';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { HonorsController } from './honors.controller';
import { HonorsRepository } from './honors.repository';
import { HonorsService } from './honors.service';

@Module({
  imports: [MemberSettingsModule],
  controllers: [HonorsController],
  providers: [HonorsService, HonorsRepository],
  exports: [HonorsService],
})
export class HonorsModule {}
