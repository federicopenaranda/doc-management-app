import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleAuth } from 'google-auth-library';
import type { Env } from '../config/env.validation.js';
import { DatabaseModule } from '../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CustomListsModule } from '../custom-lists/custom-lists.module.js';
import { DocumentTypesModule } from '../document-types/document-types.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { AttachmentsController } from './attachments.controller.js';
import { AttachmentsRepository } from './attachments.repository.js';
import { AttachmentsService } from './attachments.service.js';
import { DocumentEntryController } from './document-entry.controller.js';
import { DocumentEntryService } from './document-entry.service.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsListController } from './documents-list.controller.js';
import { DocumentsListService } from './documents-list.service.js';
import { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';
import { OBJECT_STORE, gcsObjectStore } from './object-store.js';
import { PubsubOidcGuard } from './pubsub-oidc.guard.js';
import { TikaClient } from './tika.client.js';

@Module({
  imports: [
    AuthModule,
    CustomListsModule,
    DatabaseModule,
    DocumentTypesModule,
    UploadsModule,
  ],
  controllers: [
    AttachmentsController,
    DocumentEntryController,
    DocumentsController,
    DocumentsListController,
  ],
  providers: [
    DocumentsService,
    DocumentsRepository,
    DocumentsListService,
    DocumentEntryService,
    AttachmentsRepository,
    AttachmentsService,
    PubsubOidcGuard,
    { provide: OBJECT_STORE, useFactory: () => gcsObjectStore() },
    {
      provide: TikaClient,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const auth = new GoogleAuth();
        return new TikaClient(
          // Empty when the flag is off: the client is never used then.
          config.get('TIKA_URL', { infer: true }) ?? '',
          async (audience) => {
            const client = await auth.getIdTokenClient(audience);
            return client.idTokenProvider.fetchIdToken(audience);
          },
        );
      },
    },
  ],
})
export class DocumentsModule {}
