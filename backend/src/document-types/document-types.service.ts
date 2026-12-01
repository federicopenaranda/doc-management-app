import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UsersRepository } from '../auth/users.repository.js';
import { DocumentTypesRepository } from './document-types.repository.js';
import type {
  DocumentType,
  DocumentTypeInput,
  DocumentTypeSaveResult,
} from './document-type.model.js';

const NOT_FOUND = 'Document type not found';

function saved(result: DocumentTypeSaveResult): DocumentType {
  if (result.status === 'not-found') throw new NotFoundException(NOT_FOUND);
  if (result.status === 'taken') {
    throw new ConflictException({
      message: 'A document type with this name already exists',
      field: 'name',
    });
  }
  return result.documentType;
}

/** Only an admin of an active client manages its document types, and only that client's. */
@Injectable()
export class DocumentTypesService {
  constructor(
    private readonly users: UsersRepository,
    private readonly documentTypes: DocumentTypesRepository,
  ) {}

  async list(userId: string): Promise<DocumentType[]> {
    // Editors list the types too (to add documents); every change below stays admin-only.
    const access = await this.users.documentsAccessOf(userId);
    if (!access) throw new ForbiddenException();
    return this.documentTypes.list(access.clientId);
  }

  async create(
    userId: string,
    input: DocumentTypeInput,
  ): Promise<DocumentType> {
    return saved(
      await this.documentTypes.create(
        await this.clientOf(userId),
        input,
        userId,
      ),
    );
  }

  async update(
    userId: string,
    id: string,
    input: DocumentTypeInput,
  ): Promise<DocumentType> {
    return saved(
      await this.documentTypes.update(
        await this.clientOf(userId),
        id,
        input,
        userId,
      ),
    );
  }

  async setEnabled(
    userId: string,
    id: string,
    enabled: boolean,
  ): Promise<DocumentType> {
    const type = await this.documentTypes.setEnabled(
      await this.clientOf(userId),
      id,
      enabled,
      userId,
    );
    if (!type) throw new NotFoundException(NOT_FOUND);
    return type;
  }

  async archive(userId: string, id: string): Promise<void> {
    const clientId = await this.clientOf(userId);
    if (!(await this.documentTypes.archive(clientId, id, userId))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  private async clientOf(userId: string): Promise<string> {
    const clientId = await this.users.adminClientOf(userId);
    if (!clientId) throw new ForbiddenException();
    return clientId;
  }
}
