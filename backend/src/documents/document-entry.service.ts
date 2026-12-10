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
import { AttachmentsRepository } from './attachments.repository.js';
import { UsersRepository } from '../auth/users.repository.js';
import type { Env } from '../config/env.validation.js';
import { CustomListsRepository } from '../custom-lists/custom-lists.repository.js';
import { DocumentTypesRepository } from '../document-types/document-types.repository.js';
import {
  cleanValues,
  valueProblems,
} from '../document-types/forms/form-definition.js';
import { FormsRepository } from '../document-types/forms/forms.repository.js';
import type {
  FormDefinition,
  ValueProblem,
} from '../document-types/forms/form.model.js';
import type { UrlSigner } from '../uploads/upload.model.js';
import { NOW } from '../uploads/now.js';
import { URL_SIGNER } from '../uploads/url-signer.js';
import type { EntryBody } from './document-entry.schema.js';
import type {
  CreatedDocument,
  EditDocumentForm,
  NewDocumentForm,
} from './document.model.js';
import { originalKeyForId } from './document-key.js';
import {
  DocumentsRepository,
  DuplicateFileError,
} from './documents.repository.js';

const userKeys = (def: FormDefinition) =>
  def.tabs
    .flatMap((t) => t.fields)
    .filter((f) => f.type === 'user')
    .map((f) => f.key!);
const hasUserField = (def: FormDefinition) => userKeys(def).length > 0;
/** The list fields of a form: the key of each value and the list it picks from. */
const listFields = (def: FormDefinition) =>
  def.tabs
    .flatMap((t) => t.fields)
    .filter((f) => f.type === 'list' && typeof f.settings.listId === 'string')
    .map((f) => ({ key: f.key!, listId: f.settings.listId as string }));

const VALID_FOR_MS = 15 * 60 * 1000;
const NOT_FOUND = 'Document type not found';
const DOCUMENT_NOT_FOUND = 'Document not found';

/** Adding a document from the latest published form of a type: editors and admins of the type's client. */
@Injectable()
export class DocumentEntryService {
  constructor(
    private readonly users: UsersRepository,
    private readonly types: DocumentTypesRepository,
    private readonly forms: FormsRepository,
    private readonly documents: DocumentsRepository,
    @Inject(URL_SIGNER) private readonly signer: UrlSigner,
    private readonly config: ConfigService<Env, true>,
    @Inject(NOW) private readonly now: () => Date,
    private readonly customLists: CustomListsRepository,
    private readonly attachments: AttachmentsRepository,
  ) {}

  async newForm(userId: string, typeId: string): Promise<NewDocumentForm> {
    const { access, type, form } = await this.target(userId, typeId);
    return {
      type: { id: type.id, name: type.name },
      // A published form always has a version.
      form: {
        id: form.id,
        version: form.version!,
        definition: form.definition,
      },
      users: hasUserField(form.definition)
        ? await this.users.assignableOfClient(access.clientId)
        : [],
      lists: await this.listChoices(access.clientId, form.definition),
    };
  }

  /** A saved document with the form version it was created with (not the latest), for the edit page. */
  async editForm(userId: string, id: string): Promise<EditDocumentForm> {
    const { access, document, form } = await this.editTarget(userId, id);
    return {
      document: {
        id: document.id,
        typeName: document.typeName,
        formVersion: form.version!,
        values: document.values,
      },
      definition: form.definition,
      users: hasUserField(form.definition)
        ? await this.users.assignableOfClient(access.clientId)
        : [],
      lists: await this.listChoices(access.clientId, form.definition),
      attachments: (await this.attachments.activeOf(document.id)).map(
        ({ id, fieldKey, name, sizeBytes, confirmed }) => ({
          id,
          fieldKey,
          name,
          sizeBytes,
          confirmed,
        }),
      ),
    };
  }

  /**
   * Replaces the values of a saved document, checked against its own form version. A user or list value that did not change
   * is not checked against the client's users and lists again: the user may have been disabled or the item archived since.
   */
  async update(
    userId: string,
    id: string,
    values: Record<string, unknown>,
  ): Promise<void> {
    const { access, document, form } = await this.editTarget(userId, id);
    const problems = valueProblems(form.definition, values);
    const changed = Object.fromEntries(
      Object.entries(values).filter(
        ([k, v]) => JSON.stringify(v) !== JSON.stringify(document.values[k]),
      ),
    );
    await this.addUserProblems(
      problems,
      form.definition,
      changed,
      access.clientId,
    );
    await this.addListProblems(
      problems,
      form.definition,
      changed,
      access.clientId,
    );
    this.refuse(problems);
    const saved = await this.documents.updateValues(
      id,
      access.clientId,
      cleanValues(form.definition, values),
      userId,
    );
    if (!saved) throw new NotFoundException(DOCUMENT_NOT_FOUND);
  }

  async create(userId: string, body: EntryBody): Promise<CreatedDocument> {
    const { access, form } = await this.target(userId, body.typeId);
    if (form.id !== body.formId) {
      throw new ConflictException({
        errors: [
          {
            errorCode: 'form-changed',
            message: 'A newer version of this form was published; reload it',
          },
        ],
      });
    }
    const problems = valueProblems(form.definition, body.values);
    await this.addUserProblems(
      problems,
      form.definition,
      body.values,
      access.clientId,
    );
    await this.addListProblems(
      problems,
      form.definition,
      body.values,
      access.clientId,
    );
    this.refuse(problems);
    const { file } = body;
    if (file) {
      await this.documents.releaseStaleSha256(access.clientId, file.sha256);
      await this.refuseDuplicate(access.clientId, file.sha256);
    }

    const id = randomUUID();
    const storagePath = file
      ? originalKeyForId(access.storageFolder, file.name, id)
      : null;
    try {
      await this.documents.create({
        id,
        clientId: access.clientId,
        typeId: body.typeId,
        formId: form.id,
        values: cleanValues(form.definition, body.values),
        createdBy: userId,
        storagePath,
        originalName: file?.name ?? null,
        sha256: file?.sha256 ?? null,
      });
    } catch (error) {
      // Someone saved the same file between the check and the insert.
      if (error instanceof DuplicateFileError && file) {
        await this.refuseDuplicate(access.clientId, file.sha256);
      }
      throw error;
    }
    if (!file || !storagePath) return { id, upload: null };

    // Object metadata of the upload: the worker reads who uploaded the file from here (it cannot be changed, it is signed).
    const uploadedBy = { 'x-goog-meta-uploaded-by': userId };
    const url = await this.signer.sign(
      this.config.get('GCS_BUCKET', { infer: true }),
      storagePath,
      file.contentType,
      new Date(this.now().getTime() + VALID_FOR_MS),
      uploadedBy,
    );
    return {
      id,
      upload: {
        url,
        headers: {
          'Content-Type': file.contentType,
          'x-goog-if-generation-match': '0',
          ...uploadedBy,
        },
      },
    };
  }

  /** A user field only takes an enabled user of the document's client (what the form offered). */
  private async addUserProblems(
    problems: ValueProblem[],
    definition: FormDefinition,
    values: Record<string, unknown>,
    clientId: string,
  ): Promise<void> {
    const keys = userKeys(definition).filter(
      (k) => !problems.some((p) => p.fieldKey === k) && values[k] != null,
    );
    if (keys.length === 0) return;
    const allowed = new Set(
      (await this.users.assignableOfClient(clientId)).map((u) => u.id),
    );
    for (const key of keys) {
      if (!allowed.has(values[key] as string)) {
        problems.push({ fieldKey: key, code: 'invalid' });
      }
    }
  }

  /** What each list field of the form can pick: the active items of its list; no lookup when the form has no list field. */
  private async listChoices(
    clientId: string,
    definition: FormDefinition,
  ): Promise<NewDocumentForm['lists']> {
    const ids = [...new Set(listFields(definition).map((f) => f.listId))];
    return ids.length > 0 ? this.customLists.activeChoices(clientId, ids) : {};
  }

  /** A list field only takes an active item of its own list (what the form offered). */
  private async addListProblems(
    problems: ValueProblem[],
    definition: FormDefinition,
    values: Record<string, unknown>,
    clientId: string,
  ): Promise<void> {
    const fields = listFields(definition).filter(
      (f) =>
        !problems.some((p) => p.fieldKey === f.key) && values[f.key] != null,
    );
    if (fields.length === 0) return;
    const choices = await this.listChoices(clientId, definition);
    for (const { key, listId } of fields) {
      if (!(choices[listId] ?? []).some((c) => c.id === values[key])) {
        problems.push({ fieldKey: key, code: 'invalid' });
      }
    }
  }

  /** 409 naming the document that already holds this file, when there is one. */
  private async refuseDuplicate(
    clientId: string,
    sha256: string,
  ): Promise<void> {
    const existing = await this.documents.bySha256(clientId, sha256);
    if (!existing) return;
    throw new ConflictException({
      errors: [
        {
          errorCode: 'duplicate-file',
          message: 'This file is already in another document',
          field: 'file',
          details: {
            documentId: existing.id,
            typeName: existing.typeName ?? '',
            createdAt: existing.createdAt.toISOString(),
          },
        },
      ],
    });
  }

  private refuse(problems: ValueProblem[]): void {
    if (problems.length === 0) return;
    throw new BadRequestException({
      errors: problems.map((p) => ({
        errorCode: p.code,
        message: `The value of ${p.fieldKey} is ${p.code}`,
        field: p.fieldKey,
      })),
    });
  }

  /** The user's client, a typed document of it, and the form version it was created with; 403 or 404 otherwise. */
  private async editTarget(userId: string, id: string) {
    const access = await this.users.documentsAccessOf(userId);
    if (!access) throw new ForbiddenException();
    const document = await this.documents.forEdit(id, access.clientId);
    const form = document ? await this.forms.byId(document.formId) : null;
    if (!document || !form) throw new NotFoundException(DOCUMENT_NOT_FOUND);
    return { access, document, form };
  }

  /** The user's client, the type (enabled, of that client) and its latest published form; 403 or 404 otherwise. */
  private async target(userId: string, typeId: string) {
    const access = await this.users.documentsAccessOf(userId);
    if (!access) throw new ForbiddenException();
    const type = await this.types.forEntry(access.clientId, typeId);
    if (!type?.enabled) throw new NotFoundException(NOT_FOUND);
    const form = await this.forms.latestPublished(typeId);
    if (!form) throw new NotFoundException(NOT_FOUND);
    return { access, type, form };
  }
}
