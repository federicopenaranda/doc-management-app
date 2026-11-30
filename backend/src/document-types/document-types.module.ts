import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DocumentTypesController } from './document-types.controller.js';
import { DocumentTypesRepository } from './document-types.repository.js';
import { DocumentTypesService } from './document-types.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [DocumentTypesController],
  providers: [DocumentTypesService, DocumentTypesRepository],
})
export class DocumentTypesModule {}
