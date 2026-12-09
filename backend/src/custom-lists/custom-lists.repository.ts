import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { personName } from '../document-types/person-name.js';
import type {
  CustomList,
  CustomListInput,
  CustomListItem,
  CustomListItemInput,
  CustomListItemSaveResult,
  CustomListSaveResult,
  ListChoice,
} from './custom-list.model.js';

interface ListRow {
  id: string;
  name: string;
  item_count: number;
  created_at: Date;
  updated_at: Date;
  created_by_name: string | null;
  updated_by_name: string | null;
}

interface ItemRow {
  id: string;
  name: string;
  code: string | null;
  created_at: Date;
  updated_at: Date;
}

/** The columns of a list plus the names of who created and last changed it, read from `source` aliased as t. */
const selectFrom = (source: string) =>
  `SELECT t.id, t.name, (SELECT count(*)::int FROM client_custom_list_item i WHERE i.list_id = t.id AND i.archived_at IS NULL) AS item_count, t.created_at, t.updated_at, ${personName('c')} AS created_by_name, ${personName('u')} AS updated_by_name FROM ${source} t LEFT JOIN users c ON c.id = t.created_by LEFT JOIN users u ON u.id = t.updated_by`;

/** A write that returns the changed row with the names: RETURNING cannot join, so the row goes through a CTE. */
const writeThen = (write: string) =>
  `WITH w AS (${write} RETURNING *) ${selectFrom('w')}`;

// Every change is limited to one client ($1) and to lists not archived.
const OWN = 'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL';
// The same for an item: it belongs to list $2 of client $1, and neither is archived.
const OWN_ITEM =
  'l.id = $2 AND l.client_id = $1 AND l.archived_at IS NULL AND i.archived_at IS NULL';
const ITEM_COLUMNS = 'i.id, i.name, i.code, i.created_at, i.updated_at';

const toList = (row: ListRow): CustomList => ({
  id: row.id,
  name: row.name,
  itemCount: row.item_count,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdByName: row.created_by_name,
  updatedByName: row.updated_by_name,
});

const toItem = (row: ItemRow): CustomListItem => ({
  id: row.id,
  name: row.name,
  code: row.code,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** The unique index a 23505 error names, or null for any other error. */
const violatedIndex = (error: unknown): string | null => {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === '23505' ? (constraint ?? null) : null;
};

@Injectable()
export class CustomListsRepository {
  // null while the DATABASE_ENABLED feature flag is off.
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService | null,
  ) {}

  private get pool() {
    if (!this.db) throw new Error('The database feature is not enabled');
    return this.db.pool;
  }

  /** shortcut: no paging, every list of the client at once; add it when a client has hundreds. */
  async list(clientId: string): Promise<CustomList[]> {
    const { rows } = await this.pool.query<ListRow>(
      `${selectFrom('client_custom_list')} WHERE t.client_id = $1 AND t.archived_at IS NULL ORDER BY lower(t.name), t.id`,
      [clientId],
    );
    return rows.map(toList);
  }

  create(
    clientId: string,
    input: CustomListInput,
    by: string,
  ): Promise<CustomListSaveResult> {
    return this.saveList(
      writeThen(
        'INSERT INTO client_custom_list (client_id, name, created_by, updated_by) VALUES ($1, $2, $3, $3)',
      ),
      [clientId, input.name, by],
    );
  }

  update(
    clientId: string,
    id: string,
    input: CustomListInput,
    by: string,
  ): Promise<CustomListSaveResult> {
    return this.saveList(
      writeThen(
        `UPDATE client_custom_list SET name = $3, updated_at = now(), updated_by = $4 ${OWN}`,
      ),
      [clientId, id, input.name, by],
    );
  }

  /** Archived, never deleted: the row stays, saved documents keep pointing at its items. False when there is no such list. */
  async archive(clientId: string, id: string, by: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ id: string }>(
      `UPDATE client_custom_list SET archived_at = now(), archived_by = $3 ${OWN} RETURNING id`,
      [clientId, id, by],
    );
    return rows.length > 0;
  }

  /** The active items of a list by name; null when the list is not one of the client's (or is archived). */
  async items(
    clientId: string,
    listId: string,
  ): Promise<CustomListItem[] | null> {
    const found = await this.pool.query<{ id: string }>(
      'SELECT id FROM client_custom_list WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
      [clientId, listId],
    );
    if (found.rows.length === 0) return null;
    const { rows } = await this.pool.query<ItemRow>(
      `SELECT ${ITEM_COLUMNS} FROM client_custom_list_item i WHERE i.list_id = $1 AND i.archived_at IS NULL ORDER BY lower(i.name), i.id`,
      [listId],
    );
    return rows.map(toItem);
  }

  createItem(
    clientId: string,
    listId: string,
    input: CustomListItemInput,
    by: string,
  ): Promise<CustomListItemSaveResult> {
    return this.saveItem(
      `INSERT INTO client_custom_list_item (list_id, name, code, created_by, updated_by) SELECT l.id, $3, $4, $5, $5 FROM client_custom_list l WHERE l.id = $2 AND l.client_id = $1 AND l.archived_at IS NULL RETURNING id, name, code, created_at, updated_at`,
      [clientId, listId, input.name, input.code, by],
    );
  }

  updateItem(
    clientId: string,
    listId: string,
    itemId: string,
    input: CustomListItemInput,
    by: string,
  ): Promise<CustomListItemSaveResult> {
    return this.saveItem(
      `UPDATE client_custom_list_item i SET name = $4, code = $5, updated_at = now(), updated_by = $6 FROM client_custom_list l WHERE i.id = $3 AND i.list_id = l.id AND ${OWN_ITEM} RETURNING ${ITEM_COLUMNS}`,
      [clientId, listId, itemId, input.name, input.code, by],
    );
  }

  /** Archived, never deleted. False when there is no such item. */
  async archiveItem(
    clientId: string,
    listId: string,
    itemId: string,
    by: string,
  ): Promise<boolean> {
    const { rows } = await this.pool.query<{ id: string }>(
      `UPDATE client_custom_list_item i SET archived_at = now(), archived_by = $4 FROM client_custom_list l WHERE i.id = $3 AND i.list_id = l.id AND ${OWN_ITEM} RETURNING i.id`,
      [clientId, listId, itemId, by],
    );
    return rows.length > 0;
  }

  /** Of these ids, the lists that are the client's and not archived (a form may only point at those). */
  async activeListIds(clientId: string, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const { rows } = await this.pool.query<{ id: string }>(
      'SELECT id FROM client_custom_list WHERE client_id = $1 AND archived_at IS NULL AND id = ANY($2::uuid[])',
      [clientId, ids],
    );
    return rows.map((r) => r.id);
  }

  /** What can be picked for each list: its active items by name, keyed by list id. */
  async activeChoices(
    clientId: string,
    listIds: string[],
  ): Promise<Record<string, ListChoice[]>> {
    if (listIds.length === 0) return {};
    const { rows } = await this.pool.query<{
      list_id: string;
      id: string;
      name: string;
      code: string | null;
    }>(
      'SELECT i.list_id, i.id, i.name, i.code FROM client_custom_list_item i JOIN client_custom_list l ON l.id = i.list_id WHERE l.client_id = $1 AND l.archived_at IS NULL AND i.archived_at IS NULL AND l.id = ANY($2::uuid[]) ORDER BY lower(i.name), i.id',
      [clientId, listIds],
    );
    const choices: Record<string, ListChoice[]> = {};
    for (const { list_id, ...choice } of rows) {
      (choices[list_id] ??= []).push(choice);
    }
    return choices;
  }

  private async saveList(
    sql: string,
    params: unknown[],
  ): Promise<CustomListSaveResult> {
    try {
      const { rows } = await this.pool.query<ListRow>(sql, params);
      return rows[0]
        ? { status: 'ok', list: toList(rows[0]) }
        : { status: 'not-found' };
    } catch (error) {
      if (violatedIndex(error) === 'client_custom_list_name_key') {
        return { status: 'taken' };
      }
      throw error;
    }
  }

  private async saveItem(
    sql: string,
    params: unknown[],
  ): Promise<CustomListItemSaveResult> {
    try {
      const { rows } = await this.pool.query<ItemRow>(sql, params);
      return rows[0]
        ? { status: 'ok', item: toItem(rows[0]) }
        : { status: 'not-found' };
    } catch (error) {
      const index = violatedIndex(error);
      if (index === 'client_custom_list_item_name_key') {
        return { status: 'name-taken' };
      }
      if (index === 'client_custom_list_item_code_key') {
        return { status: 'code-taken' };
      }
      throw error;
    }
  }
}
