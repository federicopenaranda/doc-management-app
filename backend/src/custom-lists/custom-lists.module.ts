import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CustomListsController } from './custom-lists.controller.js';
import { CustomListsRepository } from './custom-lists.repository.js';
import { CustomListsService } from './custom-lists.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [CustomListsController],
  providers: [CustomListsService, CustomListsRepository],
  // Forms check that a field's list is available; documents read its items.
  exports: [CustomListsRepository],
})
export class CustomListsModule {}
