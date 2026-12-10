import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersRepository } from '../auth/users.repository.js';
import type { Env } from '../config/env.validation.js';
import { FormsRepository } from '../document-types/forms/forms.repository.js';
import type { FormField } from '../document-types/forms/form.model.js';
import { NOW } from '../uploads/now.js';
import { URL_SIGNER } from '../uploads/url-signer.js';
import type { UrlSigner } from '../uploads/upload.model.js';
import { acceptsContentType, attachmentKey } from './attachment-rules.js';
import { AttachmentsRepository } from './attachments.repository.js';
import type { ObjectStore } from './document.model.js';
import { DocumentsRepository } from './documents.repository.js';
import { OBJECT_STORE } from './object-store.js';

const VALID_FOR_MS = 15 * 60 * 1000;
const MB = 1024 * 1024;

interface FileSettings {
  accept: ('pdf' | 'image' | 'word' | 'excel' | 'any')[];
  maxSizeMb: number;
  maxFiles: number;
}

const refuse = (
  Exception: typeof BadRequestException | typeof ConflictException,
  errorCode: string,
  message: string,
) => new Exception({ errors: [{ errorCode, message, field: 'file' }] });

/** The files attached to the `file` fields of a document: editors and admins of the document's client. */
@Injectable()
export class AttachmentsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly documents: DocumentsRepository,
    private readonly forms: FormsRepository,
    private readonly attachments: AttachmentsRepository,
    @Inject(URL_SIGNER) private readonly signer: UrlSigner,
    private readonly config: ConfigService<Env, true>,
    @Inject(NOW) private readonly now: () => Date,
    @Inject(OBJECT_STORE) private readonly store: ObjectStore,
  ) {}

  /** Saves the attachment (not confirmed yet) and answers the signed PUT for its file. */
  async announce(
    userId: string,
    documentId: string,
    input: {
      fieldKey: string;
      name: string;
      contentType: string;
      size: number;
    },
  ): Promise<{
    id: string;
    upload: { url: string; headers: Record<string, string> };
  }> {
    const { access, field } = await this.target(
      userId,
      documentId,
      input.fieldKey,
    );
    const settings = field.settings as unknown as FileSettings;
    if (!acceptsContentType(settings.accept, input.contentType)) {
      throw refuse(
        BadRequestException,
        'invalid-type',
        'This kind of file is not accepted',
      );
    }
    if (input.size > settings.maxSizeMb * MB) {
      throw refuse(BadRequestException, 'too-large', 'The file is too large');
    }
    if (
      (await this.attachments.activeCount(documentId, input.fieldKey)) >=
      settings.maxFiles
    ) {
      throw refuse(
        BadRequestException,
        'too-many',
        'The field holds no more files',
      );
    }
    const id = randomUUID();
    const storagePath = attachmentKey(
      access.storageFolder,
      documentId,
      input.fieldKey,
      id,
      input.name,
    );
    await this.attachments.create({
      id,
      documentId,
      fieldKey: input.fieldKey,
      name: input.name,
      contentType: input.contentType,
      sizeBytes: input.size,
      storagePath,
      createdBy: userId,
    });
    const url = await this.signer.sign(
      this.bucket(),
      storagePath,
      input.contentType,
      new Date(this.now().getTime() + VALID_FOR_MS),
      {},
    );
    return {
      id,
      upload: {
        url,
        headers: {
          'Content-Type': input.contentType,
          'x-goog-if-generation-match': '0',
        },
      },
    };
  }

  /** The browser says the file is uploaded: check the object is in the bucket and keep its real size. */
  async confirm(userId: string, documentId: string, id: string): Promise<void> {
    const { form } = await this.target(userId, documentId);
    const attachment = await this.attachment(documentId, id);
    const size = await this.store.size(this.bucket(), attachment.storagePath);
    if (size === null) {
      throw refuse(
        ConflictException,
        'not-received',
        'The file was not received',
      );
    }
    const field = form.definition.tabs
      .flatMap((t) => t.fields)
      .find((f) => f.key === attachment.fieldKey);
    const max = (field?.settings as unknown as FileSettings | undefined)
      ?.maxSizeMb;
    if (max !== undefined && size > max * MB) {
      await this.attachments.remove(id, userId);
      throw refuse(BadRequestException, 'too-large', 'The file is too large');
    }
    await this.attachments.confirm(id, size);
  }

  /** Marks it removed (confirmed or not); the file stays in the bucket. */
  async remove(userId: string, documentId: string, id: string): Promise<void> {
    await this.target(userId, documentId);
    await this.attachment(documentId, id);
    await this.attachments.remove(id, userId);
  }

  /** A link that opens the file for 15 minutes; only for a confirmed one. */
  async viewUrl(
    userId: string,
    documentId: string,
    id: string,
  ): Promise<{ url: string }> {
    await this.target(userId, documentId);
    const attachment = await this.attachment(documentId, id);
    if (!attachment.confirmed) throw new NotFoundException('File not found');
    const expires = new Date(this.now().getTime() + VALID_FOR_MS);
    return {
      url: await this.signer.signRead(
        this.bucket(),
        attachment.storagePath,
        expires,
      ),
    };
  }

  private bucket(): string {
    return this.config.get('GCS_BUCKET', { infer: true });
  }

  private async attachment(documentId: string, id: string) {
    const attachment = await this.attachments.find(documentId, id);
    if (!attachment) throw new NotFoundException('File not found');
    return attachment;
  }

  /** The user's client and the document's own form version (403, 404); with a key, that `file` field of it (400). */
  private async target(userId: string, documentId: string, fieldKey?: string) {
    const access = await this.users.documentsAccessOf(userId);
    if (!access) throw new ForbiddenException();
    const document = await this.documents.forEdit(documentId, access.clientId);
    const form = document ? await this.forms.byId(document.formId) : null;
    if (!document || !form) throw new NotFoundException('Document not found');
    let field: FormField | undefined;
    if (fieldKey !== undefined) {
      field = form.definition.tabs
        .flatMap((t) => t.fields)
        .find((f) => f.key === fieldKey && f.type === 'file');
      if (!field) {
        throw refuse(
          BadRequestException,
          'unknown-field',
          'The form has no such file field',
        );
      }
    }
    return { access, form, field: field as FormField };
  }
}
