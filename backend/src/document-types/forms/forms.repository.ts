import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { personName } from '../person-name.js';
import type { Form, FormDefinition, FormVersionSummary } from './form.model.js';

interface FormRow {
  id: string;
  version: number | null;
  status: 'draft' | 'published';
  definition: FormDefinition;
  updated_at: Date;
  updated_by_name: string | null;
  published_at: Date | null;
  published_by_name: string | null;
}

/** A form row with the names of who last changed and who published it, read from `source` aliased as f. */
const selectFrom = (source: string) =>
  `SELECT f.id, f.version, f.status, f.definition, f.updated_at, f.published_at, ${personName('u')} AS updated_by_name, ${personName('p')} AS published_by_name FROM ${source} f LEFT JOIN users u ON u.id = f.updated_by LEFT JOIN users p ON p.id = f.published_by`;

/** RETURNING cannot join, so a write's row goes through a CTE to get the names. */
const writeThen = (write: string) =>
  `WITH w AS (${write} RETURNING *) ${selectFrom('w')}`;

// The API sends times with millisecond precision; Postgres keeps microseconds.
const SAME_TIME = "date_trunc('milliseconds', updated_at)";

const toForm = (row: FormRow): Form => ({
  id: row.id,
  version: row.version,
  status: row.status,
  definition: row.definition,
  updatedAt: row.updated_at,
  updatedByName: row.updated_by_name,
  publishedAt: row.published_at,
  publishedByName: row.published_by_name,
});

/** 23505 on the one-draft or the version index: someone else got there first. */
const isRace = (error: unknown) =>
  (error as { code?: string }).code === '23505';

/**
 * The versions of the form of a document type. The caller has already checked that the type belongs to the user's client.
 * Published rows are never updated: only the draft is.
 */
@Injectable()
export class FormsRepository {
  // null while the DATABASE_ENABLED feature flag is off.
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService | null,
  ) {}

  private get pool() {
    if (!this.db) throw new Error('The database feature is not enabled');
    return this.db.pool;
  }

  async draft(typeId: string): Promise<Form | null> {
    return this.one(
      `${selectFrom('client_doc_type_form')} WHERE f.client_doc_type_id = $1 AND f.status = 'draft'`,
      [typeId],
    );
  }

  /** One version by id, whatever its status (a document keeps the version it was created with). */
  async byId(id: string): Promise<Form | null> {
    return this.one(`${selectFrom('client_doc_type_form')} WHERE f.id = $1`, [
      id,
    ]);
  }

  async latestPublished(typeId: string): Promise<Form | null> {
    return this.one(
      `${selectFrom('client_doc_type_form')} WHERE f.client_doc_type_id = $1 AND f.status = 'published' ORDER BY f.version DESC LIMIT 1`,
      [typeId],
    );
  }

  /** shortcut: reads every published definition on each save; fine for tens of versions, cache or index keys when there are hundreds. */
  async publishedDefinitions(typeId: string): Promise<FormDefinition[]> {
    const { rows } = await this.pool.query<{ definition: FormDefinition }>(
      "SELECT definition FROM client_doc_type_form WHERE client_doc_type_id = $1 AND status = 'published' ORDER BY version",
      [typeId],
    );
    return rows.map((r) => r.definition);
  }

  async versions(typeId: string): Promise<FormVersionSummary[]> {
    const { rows } = await this.pool.query<{
      version: number;
      published_at: Date;
      published_by_name: string | null;
    }>(
      `SELECT f.version, f.published_at, ${personName('p')} AS published_by_name FROM client_doc_type_form f LEFT JOIN users p ON p.id = f.published_by WHERE f.client_doc_type_id = $1 AND f.status = 'published' ORDER BY f.version DESC`,
      [typeId],
    );
    return rows.map((r) => ({
      version: r.version,
      publishedAt: r.published_at,
      publishedByName: r.published_by_name,
    }));
  }

  /** Null when another draft appeared meanwhile. */
  insertDraft(
    typeId: string,
    definition: FormDefinition,
    by: string,
  ): Promise<Form | null> {
    return this.write(
      "INSERT INTO client_doc_type_form (client_doc_type_id, status, definition, created_by, updated_by) VALUES ($1, 'draft', $2, $3, $3)",
      [typeId, JSON.stringify(definition), by],
    );
  }

  /** Overwrites the draft only if it is still the one the user saw; null otherwise. */
  updateDraft(
    typeId: string,
    definition: FormDefinition,
    seen: Date,
    by: string,
  ): Promise<Form | null> {
    return this.write(
      `UPDATE client_doc_type_form SET definition = $2, updated_by = $3, updated_at = now() WHERE client_doc_type_id = $1 AND status = 'draft' AND ${SAME_TIME} = $4`,
      [typeId, JSON.stringify(definition), by, seen],
    );
  }

  /** The draft the user saw becomes the next version; null when the draft changed or someone published at the same moment. */
  publish(typeId: string, seen: Date, by: string): Promise<Form | null> {
    return this.write(
      `UPDATE client_doc_type_form SET status = 'published', version = (SELECT coalesce(max(version), 0) + 1 FROM client_doc_type_form WHERE client_doc_type_id = $1), published_by = $2, published_at = now() WHERE client_doc_type_id = $1 AND status = 'draft' AND ${SAME_TIME} = $3`,
      [typeId, by, seen],
    );
  }

  private async one(sql: string, params: unknown[]): Promise<Form | null> {
    const { rows } = await this.pool.query<FormRow>(sql, params);
    return rows[0] ? toForm(rows[0]) : null;
  }

  private async write(write: string, params: unknown[]): Promise<Form | null> {
    try {
      return await this.one(writeThen(write), params);
    } catch (error) {
      if (isRace(error)) return null;
      throw error;
    }
  }
}
