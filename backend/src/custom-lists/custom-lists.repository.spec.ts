import type { DatabaseService } from '../database/database.service.js';
import { CustomListsRepository } from './custom-lists.repository.js';

const listRow = {
  id: 'l1',
  name: 'Suppliers',
  item_count: 2,
  created_at: new Date('2026-12-09T12:00:00Z'),
  updated_at: new Date('2026-12-09T12:00:00Z'),
  created_by_name: 'Ana García',
  updated_by_name: 'Luis Pérez',
};
const list = {
  id: 'l1',
  name: 'Suppliers',
  itemCount: 2,
  createdAt: listRow.created_at,
  updatedAt: listRow.updated_at,
  createdByName: 'Ana García',
  updatedByName: 'Luis Pérez',
};
const itemRow = {
  id: 'i1',
  name: 'Acme',
  code: 'A-1',
  created_at: new Date('2026-12-09T12:00:00Z'),
  updated_at: new Date('2026-12-09T12:00:00Z'),
};
const item = {
  id: 'i1',
  name: 'Acme',
  code: 'A-1',
  createdAt: itemRow.created_at,
  updatedAt: itemRow.updated_at,
};

/** Each query answers the next of `answers` (the last one repeats). */
function setup(...answers: unknown[][]) {
  const query = vi.fn();
  answers.forEach((rows) => query.mockResolvedValueOnce({ rows }));
  query.mockResolvedValue({ rows: answers.at(-1) ?? [] });
  const repository = new CustomListsRepository({
    pool: { query },
  } as unknown as DatabaseService);
  return { repository, query };
}
const call = (query: ReturnType<typeof vi.fn>, n = 0) =>
  query.mock.calls[n] as [string, unknown[]];
const uniqueViolation = (constraint: string) =>
  Object.assign(new Error('duplicate'), { code: '23505', constraint });

describe('CustomListsRepository lists', () => {
  it('list() returns the lists of one client that are not archived, by name, counting only active items', async () => {
    const { repository, query } = setup([listRow]);

    expect(await repository.list('c1')).toEqual([list]);

    const [sql, params] = call(query);
    expect(sql).toContain('WHERE t.client_id = $1 AND t.archived_at IS NULL');
    expect(sql).toContain('ORDER BY lower(t.name), t.id');
    expect(sql).toContain('i.archived_at IS NULL');
    expect(params).toEqual(['c1']);
  });

  it('create() adds the list to the client, recording who made it', async () => {
    const { repository, query } = setup([listRow]);

    expect(await repository.create('c1', { name: 'Suppliers' }, 'u1')).toEqual({
      status: 'ok',
      list,
    });

    const [sql, params] = call(query);
    expect(sql).toContain('INSERT INTO client_custom_list');
    expect(params).toEqual(['c1', 'Suppliers', 'u1']);
  });

  it('update() is limited to a list of the client that is not archived; no row is not-found', async () => {
    const { repository, query } = setup([]);

    expect(await repository.update('c1', 'l1', { name: 'X' }, 'u1')).toEqual({
      status: 'not-found',
    });

    const [sql, params] = call(query);
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(params).toEqual(['c1', 'l1', 'X', 'u1']);
  });

  it('answers taken when another list of the client has the name', async () => {
    const { repository, query } = setup();
    query.mockReset();
    query.mockRejectedValue(uniqueViolation('client_custom_list_name_key'));

    expect(await repository.create('c1', { name: 'Suppliers' }, 'u1')).toEqual({
      status: 'taken',
    });
  });

  it('rethrows any other database error', async () => {
    const { repository, query } = setup();
    query.mockReset();
    query.mockRejectedValue(new Error('boom'));

    await expect(
      repository.create('c1', { name: 'Suppliers' }, 'u1'),
    ).rejects.toThrow('boom');
  });

  it('archive() marks the list archived and says whether it existed', async () => {
    const found = setup([{ id: 'l1' }]);
    expect(await found.repository.archive('c1', 'l1', 'u1')).toBe(true);
    const [sql, params] = call(found.query);
    expect(sql).toContain('archived_at = now(), archived_by = $3');
    expect(params).toEqual(['c1', 'l1', 'u1']);

    expect(await setup([]).repository.archive('c1', 'l1', 'u1')).toBe(false);
  });
});

describe('CustomListsRepository items', () => {
  it("items() is null for a list that is not the client's, without reading items", async () => {
    const { repository, query } = setup([]);

    expect(await repository.items('c1', 'l1')).toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('items() returns the active items by name', async () => {
    const { repository, query } = setup([{ id: 'l1' }], [itemRow]);

    expect(await repository.items('c1', 'l1')).toEqual([item]);

    const [sql, params] = call(query, 1);
    expect(sql).toContain('i.archived_at IS NULL');
    expect(sql).toContain('ORDER BY lower(i.name), i.id');
    expect(params).toEqual(['l1']);
  });

  it('createItem() inserts only into a list of the client that is not archived', async () => {
    const { repository, query } = setup([itemRow]);

    expect(
      await repository.createItem(
        'c1',
        'l1',
        { name: 'Acme', code: 'A-1' },
        'u1',
      ),
    ).toEqual({ status: 'ok', item });

    const [sql, params] = call(query);
    expect(sql).toContain('INSERT INTO client_custom_list_item');
    expect(sql).toContain('l.client_id = $1');
    expect(sql).toContain('l.archived_at IS NULL');
    expect(params).toEqual(['c1', 'l1', 'Acme', 'A-1', 'u1']);
  });

  it("createItem() is not-found when the list is not the client's", async () => {
    const { repository } = setup([]);

    expect(
      await repository.createItem(
        'c1',
        'l1',
        { name: 'Acme', code: null },
        'u1',
      ),
    ).toEqual({ status: 'not-found' });
  });

  it.each([
    ['client_custom_list_item_name_key', 'name-taken'],
    ['client_custom_list_item_code_key', 'code-taken'],
  ])('answers %s as %s', async (constraint, status) => {
    const { repository, query } = setup();
    query.mockReset();
    query.mockRejectedValue(uniqueViolation(constraint));

    expect(
      await repository.createItem(
        'c1',
        'l1',
        { name: 'Acme', code: 'A-1' },
        'u1',
      ),
    ).toEqual({ status });
  });

  it('updateItem() is limited to an active item of an active list of the client', async () => {
    const { repository, query } = setup([itemRow]);

    expect(
      await repository.updateItem(
        'c1',
        'l1',
        'i1',
        { name: 'Acme', code: null },
        'u1',
      ),
    ).toEqual({ status: 'ok', item });

    const [sql, params] = call(query);
    expect(sql).toContain('l.client_id = $1');
    expect(sql).toContain('i.archived_at IS NULL');
    expect(params).toEqual(['c1', 'l1', 'i1', 'Acme', null, 'u1']);
  });

  it('archiveItem() marks the item archived and says whether it existed', async () => {
    const found = setup([{ id: 'i1' }]);
    expect(await found.repository.archiveItem('c1', 'l1', 'i1', 'u1')).toBe(
      true,
    );
    expect(call(found.query)[0]).toContain(
      'archived_at = now(), archived_by = $4',
    );

    expect(await setup([]).repository.archiveItem('c1', 'l1', 'i1', 'u1')).toBe(
      false,
    );
  });
});

describe('CustomListsRepository for forms and documents', () => {
  it('activeListIds() returns only ids of non-archived lists of the client', async () => {
    const { repository, query } = setup([{ id: 'l1' }]);

    expect(await repository.activeListIds('c1', ['l1', 'l2'])).toEqual(['l1']);

    const [sql, params] = call(query);
    expect(sql).toContain('client_id = $1');
    expect(sql).toContain('archived_at IS NULL');
    expect(params).toEqual(['c1', ['l1', 'l2']]);
  });

  it('activeListIds() and activeChoices() do not query for no lists', async () => {
    const { repository, query } = setup([]);

    expect(await repository.activeListIds('c1', [])).toEqual([]);
    expect(await repository.activeChoices('c1', [])).toEqual({});
    expect(query).not.toHaveBeenCalled();
  });

  it('activeChoices() groups the active items of active lists of the client by list id', async () => {
    const { repository, query } = setup([
      { list_id: 'l1', id: 'i1', name: 'Acme', code: 'A-1' },
      { list_id: 'l1', id: 'i2', name: 'Beta', code: null },
      { list_id: 'l2', id: 'i3', name: 'Zed', code: null },
    ]);

    expect(await repository.activeChoices('c1', ['l1', 'l2'])).toEqual({
      l1: [
        { id: 'i1', name: 'Acme', code: 'A-1' },
        { id: 'i2', name: 'Beta', code: null },
      ],
      l2: [{ id: 'i3', name: 'Zed', code: null }],
    });

    const [sql, params] = call(query);
    expect(sql).toContain('l.client_id = $1');
    expect(sql).toContain('l.archived_at IS NULL');
    expect(sql).toContain('i.archived_at IS NULL');
    expect(params).toEqual(['c1', ['l1', 'l2']]);
  });
});
