import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { personName } from './person-name.js';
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
  created_by_name: string | null;
  updated_by_name: string | null;
  has_published_form: boolean;
}

/** The columns of a type plus the names of who created and last changed it, read from `source` aliased as t. */
const selectFrom = (source: string) =>
  `SELECT t.id, t.name, t.document_type, t.enabled, t.created_at, t.updated_at, ${personName('c')} AS created_by_name, ${personName('u')} AS updated_by_name, EXISTS (SELECT 1 FROM client_doc_type_form f WHERE f.client_doc_type_id = t.id AND f.status = 'published') AS has_published_form FROM ${source} t LEFT JOIN users c ON c.id = t.created_by LEFT JOIN users u ON u.id = t.updated_by`;

/** A write that returns the changed row with the names: RETURNING cannot join, so the row goes through a CTE. */
const writeThen = (write: string) =>
  `WITH w AS (${write} RETURNING *) ${selectFrom('w')}`;

// Every change is limited to one client ($1) and to types not archived.
const OWN = 'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL';

const toDocumentType = (row: DocumentTypeRow): DocumentType => ({
  id: row.id,
  name: row.name,
  documentType: row.document_type,
  enabled: row.enabled,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdByName: row.created_by_name,
  updatedByName: row.updated_by_name,
  hasPublishedForm: row.has_published_form,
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
      `${selectFrom('client_doc_type')} WHERE t.client_id = $1 AND t.archived_at IS NULL ORDER BY lower(t.name), t.id`,
      [clientId],
    );
    return rows.map(toDocumentType);
  }

  create(
    clientId: string,
    input: DocumentTypeInput,
    by: string,
  ): Promise<DocumentTypeSaveResult> {
    return this.save(
      writeThen(
        'INSERT INTO client_doc_type (client_id, name, document_type, created_by, updated_by) VALUES ($1, $2, $3, $4, $4)',
      ),
      [clientId, input.name, input.documentType, by],
    );
  }

  update(
    clientId: string,
    id: string,
    input: DocumentTypeInput,
    by: string,
  ): Promise<DocumentTypeSaveResult> {
    return this.save(
      writeThen(
        `UPDATE client_doc_type SET name = $3, document_type = $4, updated_at = now(), updated_by = $5 ${OWN}`,
      ),
      [clientId, id, input.name, input.documentType, by],
    );
  }

  async setEnabled(
    clientId: string,
    id: string,
    enabled: boolean,
    by: string,
  ): Promise<DocumentType | null> {
    const { rows } = await this.pool.query<DocumentTypeRow>(
      writeThen(
        `UPDATE client_doc_type SET enabled = $3, updated_at = now(), updated_by = $4 ${OWN}`,
      ),
      [clientId, id, enabled, by],
    );
    return rows[0] ? toDocumentType(rows[0]) : null;
  }

  /** Name and enabled flag of a type of the client that is not archived, for adding documents; null otherwise. */
  async forEntry(
    clientId: string,
    id: string,
  ): Promise<{ id: string; name: string; enabled: boolean } | null> {
    const { rows } = await this.pool.query<{
      id: string;
      name: string;
      enabled: boolean;
    }>(
      'SELECT id, name, enabled FROM client_doc_type WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
      [clientId, id],
    );
    return rows[0] ?? null;
  }

  /** True for a type of the client that is not archived. */
  async exists(clientId: string, id: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ id: string }>(
      'SELECT id FROM client_doc_type WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
      [clientId, id],
    );
    return rows.length > 0;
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
