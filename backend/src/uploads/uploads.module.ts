import { Module } from '@nestjs/common';
import { NOW } from './now.js';
import { URL_SIGNER, gcsUrlSigner } from './url-signer.js';

/** The URL signer and the clock, shared by adding documents (signed PUT) and the documents list (signed read). */
@Module({
  exports: [URL_SIGNER, NOW],
  providers: [
    { provide: URL_SIGNER, useFactory: () => gcsUrlSigner() },
    { provide: NOW, useValue: () => new Date() },
  ],
})
export class UploadsModule {}
