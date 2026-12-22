import { Module } from '@nestjs/common';
import { FoldersModule } from '../folders/folders.module';
import { MeModule } from '../me/me.module';
import { FieldsRepository } from './fields.repository';
import { FieldsService } from './fields.service';
import { ScoreImportRepository } from './score-import.repository';
import { ScoreImportService } from './score-import.service';
import { ScoresController } from './scores.controller';
import { ScoresRepository } from './scores.repository';
import { ScoresService } from './scores.service';

@Module({
  imports: [MeModule, FoldersModule],
  controllers: [ScoresController],
  providers: [ScoresRepository, FieldsRepository, ScoreImportRepository, ScoresService, FieldsService, ScoreImportService],
  exports: [ScoresRepository],
})
export class ScoresModule {}
