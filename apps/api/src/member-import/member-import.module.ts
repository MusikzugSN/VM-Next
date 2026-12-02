import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { IMPORT_LIMITS } from '@vm-web/shared';
import { ensureUploadTempDir } from '../common/files/upload-temp';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembersModule } from '../members/members.module';
import { MemberFieldsModule } from '../member-fields/member-fields.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { MemberImportController } from './member-import.controller';
import { MemberImportRepository } from './member-import.repository';
import { MemberImportService } from './member-import.service';

export const importMulterOptions = () => ({ dest: ensureUploadTempDir(), limits: { fileSize: IMPORT_LIMITS.fileBytes, files: 1, fields: 2 } });

@Module({
  imports: [MulterModule.registerAsync({ useFactory: importMulterOptions }), MemberSettingsModule, MembersModule, PrivacyModule, MemberFieldsModule],
  controllers: [MemberImportController],
  providers: [MemberImportRepository, MemberImportService],
})
export class MemberImportModule {}
