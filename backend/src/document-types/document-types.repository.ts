import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type {
  DocumentType,
  DocumentTypeInput,
  DocumentTypeKind,
  DocumentTypeSaveResult,
} from './document-type.model.js';

interface DocumentTypeRow {
  id: string;
  name: string;
  document_type: DocumentTypeKind;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS = 'id, name, document_type, enabled, created_at, updated_at';
// Every change is limited to one client ($1) and to types not archived.
const OWN = 'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL';

const toDocumentType = (row: DocumentTypeRow): DocumentType => ({
  id: row.id,
  name: row.name,
  documentType: row.document_type,
  enabled: row.enabled,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** 23505 on the name index: another type of the client already has this name. */
const isNameTaken = (error: unknown) => {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === '23505' && constraint === 'client_doc_type_name_key';
};

@Injectable()
export class DocumentTypesRepository {
  // null while the DATABASE_ENABLED feature flag is off.
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService | null,
  ) {}

  private get pool() {
    if (!this.db) throw new Error('The database feature is not enabled');
    return this.db.pool;
  }

  /** shortcut: no paging, every type of the client at once; add it when a client has hundreds. */
  async list(clientId: string): Promise<DocumentType[]> {
    const { rows } = await this.pool.query<DocumentTypeRow>(
      `SELECT ${COLUMNS} FROM client_doc_type WHERE client_id = $1 AND archived_at IS NULL ORDER BY lower(name), id`,
      [clientId],
    );
    return rows.map(toDocumentType);
  }

  create(
    clientId: string,
    input: DocumentTypeInput,
  ): Promise<DocumentTypeSaveResult> {
    return this.save(
      `INSERT INTO client_doc_type (client_id, name, document_type) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
      [clientId, input.name, input.documentType],
    );
  }

  update(
    clientId: string,
    id: string,
    input: DocumentTypeInput,
  ): Promise<DocumentTypeSaveResult> {
    return this.save(
      `UPDATE client_doc_type SET name = $3, document_type = $4, updated_at = now() ${OWN} RETURNING ${COLUMNS}`,
      [clientId, id, input.name, input.documentType],
    );
  }

  async setEnabled(
    clientId: string,
    id: string,
    enabled: boolean,
  ): Promise<DocumentType | null> {
    const { rows } = await this.pool.query<DocumentTypeRow>(
      `UPDATE client_doc_type SET enabled = $3, updated_at = now() ${OWN} RETURNING ${COLUMNS}`,
      [clientId, id, enabled],
    );
    return rows[0] ? toDocumentType(rows[0]) : null;
  }

  /** Archived, never deleted: the row and its history stay. False when there is no such type. */
  async archive(clientId: string, id: string, by: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ id: string }>(
      `UPDATE client_doc_type SET archived_at = now(), archived_by = $3 ${OWN} RETURNING id`,
      [clientId, id, by],
    );
    return rows.length > 0;
  }

  private async save(
    sql: string,
    params: unknown[],
  ): Promise<DocumentTypeSaveResult> {
    try {
      const { rows } = await this.pool.query<DocumentTypeRow>(sql, params);
      return rows[0]
        ? { status: 'ok', documentType: toDocumentType(rows[0]) }
        : { status: 'not-found' };
    } catch (error) {
      if (isNameTaken(error)) return { status: 'taken' };
      throw error;
    }
  }
}
