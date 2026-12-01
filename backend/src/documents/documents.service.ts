import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { parseOriginal, processedKey } from './document-key.js';
import { DocumentsRepository } from './documents.repository.js';
import { buildOkf } from './okf.js';
import { OBJECT_STORE } from './object-store.js';
import type { ObjectStore } from './document.model.js';
import { TikaClient } from './tika.client.js';
import type { DocumentEvent } from './document.model.js';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    private readonly tika: TikaClient,
    private readonly documents: DocumentsRepository,
  ) {}

  /** Turns one original into `processed/<client>/<doc>/document.md`, in the same bucket. Errors propagate so Pub/Sub retries. */
  async process(event: DocumentEvent): Promise<void> {
    const bytes = await this.store.download(event.bucket, event.name);
    // Before reading the text, so the document shows its file even when Tika fails; a database failure retries the message.
    await this.record(event, createHash('sha256').update(bytes).digest('hex'));
    const result = await this.tika.extract(bytes, event.contentType);
    const okf = buildOkf({
      title: result.title ?? event.name.split('/').pop() ?? event.name,
      resource: `gs://${event.bucket}/${event.name}`,
      created: new Date(),
      metadata: result.metadata,
      content: result.content,
    });
    const key = processedKey(event.name);
    if (key === undefined) throw new Error(`Not an original: ${event.name}`);
    await this.store.upload(event.bucket, key, okf);
  }

  /** Completes the saved document with its file. Problems are logged, never retried: retrying cannot fix them. */
  private async record(event: DocumentEvent, sha256: string): Promise<void> {
    const uploadedBy = z.uuid().safeParse(event.metadata?.['uploaded-by']);
    if (!parseOriginal(event.name) || !uploadedBy.success) {
      this.logger.warn(`Not recording ${event.name}: no valid uploader`);
      return;
    }
    const { result, previousSha256 } = await this.documents.landed({
      storagePath: event.name,
      sizeBytes: event.size,
      uploadedBy: uploadedBy.data,
      sha256,
    });
    if (result === 'unknown') {
      this.logger.warn(`No saved document has the file ${event.name}`);
    } else if (result === 'sha-clash') {
      this.logger.error(
        `The file ${event.name} has the sha256 of another document of its client; its stored sha256 was kept`,
      );
    } else if (previousSha256 !== null && previousSha256 !== sha256) {
      this.logger.warn(
        `The sha256 sent by the browser for ${event.name} did not match the file; the real one was stored`,
      );
    }
  }
}
