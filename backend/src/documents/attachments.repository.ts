import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Attachment, NewAttachment } from './attachment.model.js';

interface Row {
  id: string;
  field_key: string;
  file_name: string;
  content_type: string;
  size_bytes: string;
  storage_path: string;
  confirmed: boolean;
}

const COLUMNS =
  'id, field_key, file_name, content_type, size_bytes, storage_path, confirmed_at IS NOT NULL AS confirmed';

const toAttachment = (row: Row): Attachment => ({
  id: row.id,
  fieldKey: row.field_key,
  name: row.file_name,
  contentType: row.content_type,
  // bigint arrives as text; a file is far below 2^53 bytes.
  sizeBytes: Number(row.size_bytes),
  confirmed: row.confirmed,
  storagePath: row.storage_path,
});

/** The files attached to the `file` fields of documents. The caller has already checked the document is the user's. */
@Injectable()
export class AttachmentsRepository {
  // null while the DATABASE_ENABLED feature flag is off.
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService | null,
  ) {}

  private get pool() {
    if (!this.db) throw new Error('The database feature is not enabled');
    return this.db.pool;
  }

  async create(a: NewAttachment): Promise<void> {
    await this.pool.query(
      'INSERT INTO document_attachment (id, document_id, field_key, file_name, content_type, size_bytes, storage_path, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [
        a.id,
        a.documentId,
        a.fieldKey,
        a.name,
        a.contentType,
        a.sizeBytes,
        a.storagePath,
        a.createdBy,
      ],
    );
  }

  /** Not removed ones, oldest first. */
  async activeOf(documentId: string): Promise<Attachment[]> {
    const { rows } = await this.pool.query<Row>(
      `SELECT ${COLUMNS} FROM document_attachment WHERE document_id = $1 AND removed_at IS NULL ORDER BY created_at, id`,
      [documentId],
    );
    return rows.map(toAttachment);
  }

  async activeCount(documentId: string, fieldKey: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM document_attachment WHERE document_id = $1 AND field_key = $2 AND removed_at IS NULL',
      [documentId, fieldKey],
    );
    return rows[0]?.count ?? 0;
  }

  async find(documentId: string, id: string): Promise<Attachment | null> {
    const { rows } = await this.pool.query<Row>(
      `SELECT ${COLUMNS} FROM document_attachment WHERE document_id = $1 AND id = $2 AND removed_at IS NULL`,
      [documentId, id],
    );
    return rows[0] ? toAttachment(rows[0]) : null;
  }

  async confirm(id: string, sizeBytes: number): Promise<void> {
    await this.pool.query(
      'UPDATE document_attachment SET confirmed_at = now(), size_bytes = $2 WHERE id = $1',
      [id, sizeBytes],
    );
  }

  /** Marks it removed (who and when); the row and the object stay, for the history. */
  async remove(id: string, userId: string): Promise<void> {
    await this.pool.query(
      'UPDATE document_attachment SET removed_at = now(), removed_by = $2 WHERE id = $1 AND removed_at IS NULL',
      [id, userId],
    );
  }
}
