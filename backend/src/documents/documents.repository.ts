import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type {
  DocumentSummary,
  NewDocument,
  NewEntry,
} from './document.model.js';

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
   * Adds the document to the client that owns the folder in its path. The same path again (a redelivered message) only
   * refreshes the size and the update time. False when no client has that folder, so nothing was recorded.
   */
  async record(document: NewDocument): Promise<boolean> {
    const { rows } = await this.pool.query<{ id: string }>(
      'INSERT INTO documents (client_id, storage_path, original_name, size_bytes, uploaded_by) SELECT id, $2, $3, $4, $5 FROM clients WHERE storage_folder = $1 ON CONFLICT (storage_path) DO UPDATE SET size_bytes = EXCLUDED.size_bytes, updated_at = now() RETURNING id',
      [
        document.clientFolder,
        document.storagePath,
        document.originalName,
        document.sizeBytes,
        document.uploadedBy,
      ],
    );
    return rows.length > 0;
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

  /** The documents of one client, newest first. */
  async listForClient(clientId: string): Promise<DocumentSummary[]> {
    const { rows } = await this.pool.query<{
      id: string;
      original_name: string;
      size_bytes: string;
      created_at: Date;
    }>(
      'SELECT id, original_name, size_bytes, created_at FROM documents WHERE client_id = $1 ORDER BY created_at DESC, id',
      [clientId],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.original_name,
      // bigint arrives as text; a file is far below 2^53 bytes.
      sizeBytes: Number(row.size_bytes),
      createdAt: row.created_at,
    }));
  }

  /** Where the file is in the bucket, only for a document of that client; null otherwise. */
  async pathOf(id: string, clientId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ storage_path: string }>(
      'SELECT storage_path FROM documents WHERE id = $1 AND client_id = $2',
      [id, clientId],
    );
    return rows[0]?.storage_path ?? null;
  }
}
