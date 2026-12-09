import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { personName } from '../document-types/person-name.js';
import type {
  DocumentSummary,
  EditableDocument,
  LandedFile,
  LandedResult,
  NewEntry,
} from './document.model.js';

/** 23505 on the unique client + sha256 index. */
const isShaClash = (error: unknown) => {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === '23505' && constraint === 'documents_client_sha256_key';
};

/** The client already holds a document with the same file (unique client + sha256). */
export class DuplicateFileError extends Error {}

@Injectable()
export class DocumentsRepository {
  // null while the DATABASE_ENABLED feature flag is off.
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService | null,
  ) {}

  private get pool() {
    if (!this.db) throw new Error('The database feature is not enabled');
    return this.db.pool;
  }

  /**
   * The worker saw the file of a saved document land: records its real size, uploader and sha256. The same path again (a
   * redelivered message) repeats the same update. `previousSha256` is what the browser sent, to compare.
   */
  async landed(input: LandedFile): Promise<LandedResult> {
    const update = (setSha: boolean) =>
      this.pool.query<{ previous_sha256: string | null }>(
        `UPDATE documents d SET size_bytes = $2, uploaded_by = $3, ${setSha ? 'sha256 = $4, ' : ''}updated_at = now() FROM (SELECT id, sha256 AS previous_sha256 FROM documents WHERE storage_path = $1) old WHERE d.id = old.id RETURNING old.previous_sha256`,
        setSha
          ? [input.storagePath, input.sizeBytes, input.uploadedBy, input.sha256]
          : [input.storagePath, input.sizeBytes, input.uploadedBy],
      );
    let result: LandedResult['result'] = 'updated';
    let rows: { previous_sha256: string | null }[];
    try {
      ({ rows } = await update(true));
    } catch (error) {
      if (!isShaClash(error)) throw error;
      result = 'sha-clash';
      ({ rows } = await update(false));
    }
    const row = rows[0];
    return row
      ? { result, previousSha256: row.previous_sha256 }
      : { result: 'unknown', previousSha256: null };
  }

  /** Saves a filled-in document; the size stays empty until the worker sees its file land. */
  async create(entry: NewEntry): Promise<void> {
    try {
      await this.pool.query(
        'INSERT INTO documents (id, client_id, client_doc_type_id, client_doc_type_form_id, "values", created_by, updated_by, storage_path, original_name, sha256) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9)',
        [
          entry.id,
          entry.clientId,
          entry.typeId,
          entry.formId,
          JSON.stringify(entry.values),
          entry.createdBy,
          entry.storagePath,
          entry.originalName,
          entry.sha256,
        ],
      );
    } catch (error) {
      const { code, constraint } = error as {
        code?: string;
        constraint?: string;
      };
      if (code === '23505' && constraint === 'documents_client_sha256_key') {
        throw new DuplicateFileError('The client already has this file');
      }
      throw error;
    }
  }

  /**
   * Frees the hash of documents of the client whose file never arrived: their 15-minute upload link has expired, so the
   * file cannot land any more, and the same file may be added again (the record stays, as "File not received").
   */
  async releaseStaleSha256(clientId: string, sha256: string): Promise<void> {
    await this.pool.query(
      "UPDATE documents SET sha256 = NULL, updated_at = now() WHERE client_id = $1 AND sha256 = $2 AND size_bytes IS NULL AND created_at < now() - interval '15 minutes'",
      [clientId, sha256],
    );
  }

  /** The document of the client that already holds this file, if any. */
  async bySha256(
    clientId: string,
    sha256: string,
  ): Promise<{ id: string; typeName: string | null; createdAt: Date } | null> {
    const { rows } = await this.pool.query<{
      id: string;
      type_name: string | null;
      created_at: Date;
    }>(
      'SELECT d.id, t.name AS type_name, d.created_at FROM documents d LEFT JOIN client_doc_type t ON t.id = d.client_doc_type_id WHERE d.client_id = $1 AND d.sha256 = $2',
      [clientId, sha256],
    );
    const row = rows[0];
    return row
      ? { id: row.id, typeName: row.type_name, createdAt: row.created_at }
      : null;
  }

  /** The documents of one client, newest first. Old uploads have no creator: their uploader is shown instead. */
  async listForClient(clientId: string): Promise<DocumentSummary[]> {
    const { rows } = await this.pool.query<{
      id: string;
      type_name: string | null;
      original_name: string | null;
      size_bytes: string | null;
      created_by_name: string | null;
      created_at: Date;
    }>(
      `SELECT d.id, t.name AS type_name, d.original_name, d.size_bytes, ${personName('c')} AS created_by_name, d.created_at FROM documents d LEFT JOIN client_doc_type t ON t.id = d.client_doc_type_id LEFT JOIN users c ON c.id = coalesce(d.created_by, d.uploaded_by) WHERE d.client_id = $1 ORDER BY d.created_at DESC, d.id`,
      [clientId],
    );
    return rows.map((row) => ({
      id: row.id,
      typeName: row.type_name,
      name: row.original_name,
      // bigint arrives as text; a file is far below 2^53 bytes. Null until the file has landed.
      sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
      createdByName: row.created_by_name,
      createdAt: row.created_at,
    }));
  }

  /** Where the file is in the bucket, only for a document of that client whose file has landed; null otherwise. */
  async pathOf(id: string, clientId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ storage_path: string }>(
      'SELECT storage_path FROM documents WHERE id = $1 AND client_id = $2 AND size_bytes IS NOT NULL',
      [id, clientId],
    );
    return rows[0]?.storage_path ?? null;
  }

  /** A document of the client that has a type and a form version (older uploads have none); null otherwise. */
  async forEdit(
    id: string,
    clientId: string,
  ): Promise<EditableDocument | null> {
    const { rows } = await this.pool.query<{
      id: string;
      type_id: string;
      type_name: string;
      form_id: string;
      values: Record<string, unknown>;
    }>(
      'SELECT d.id, t.id AS type_id, t.name AS type_name, d.client_doc_type_form_id AS form_id, d."values" FROM documents d JOIN client_doc_type t ON t.id = d.client_doc_type_id WHERE d.id = $1 AND d.client_id = $2 AND d.client_doc_type_form_id IS NOT NULL',
      [id, clientId],
    );
    const row = rows[0];
    return row
      ? {
          id: row.id,
          typeId: row.type_id,
          typeName: row.type_name,
          formId: row.form_id,
          values: row.values,
        }
      : null;
  }

  /** Replaces the values of a document of the client; the original file and its hash are never touched. */
  async updateValues(
    id: string,
    clientId: string,
    values: Record<string, unknown>,
    userId: string,
  ): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'UPDATE documents SET "values" = $3, updated_by = $4, updated_at = now() WHERE id = $1 AND client_id = $2',
      [id, clientId, JSON.stringify(values), userId],
    );
    return (rowCount ?? 0) > 0;
  }
}
