import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CustomListsModule } from '../custom-lists/custom-lists.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DocumentTypesController } from './document-types.controller.js';
import { DocumentTypesRepository } from './document-types.repository.js';
import { DocumentTypesService } from './document-types.service.js';
import { FormsController } from './forms/forms.controller.js';
import { FormsRepository } from './forms/forms.repository.js';
import { FormsService } from './forms/forms.service.js';

@Module({
  imports: [AuthModule, CustomListsModule, DatabaseModule],
  controllers: [DocumentTypesController, FormsController],
  providers: [
    DocumentTypesService,
    DocumentTypesRepository,
    FormsService,
    FormsRepository,
  ],
  // Adding documents reads the types and their published forms.
  exports: [DocumentTypesRepository, FormsRepository],
})
export class DocumentTypesModule {}
