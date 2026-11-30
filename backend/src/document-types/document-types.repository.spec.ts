import type { DatabaseService } from '../database/database.service.js';
import { DocumentTypesRepository } from './document-types.repository.js';

const row = {
  id: 't1',
  name: 'Invoice',
  document_type: 'record',
  enabled: true,
  created_at: new Date('2026-11-30T12:00:00Z'),
  updated_at: new Date('2026-11-30T12:00:00Z'),
};
const documentType = {
  id: 't1',
  name: 'Invoice',
  documentType: 'record',
  enabled: true,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
};
const input = { name: 'Invoice', documentType: 'record' as const };

function setup(rows: unknown[] = [row]) {
  const query = vi.fn().mockResolvedValue({ rows });
  const repository = new DocumentTypesRepository({
    pool: { query },
  } as unknown as DatabaseService);
  return { repository, query };
}

const call = (query: ReturnType<typeof vi.fn>) =>
  query.mock.calls[0] as [string, unknown[]];

describe('DocumentTypesRepository', () => {
  it('list() returns the types of one client that are not archived, by name', async () => {
    const { repository, query } = setup();

    expect(await repository.list('c1')).toEqual([documentType]);

    const [sql, params] = call(query);
    expect(sql).toContain('WHERE client_id = $1 AND archived_at IS NULL');
    expect(sql).toContain('ORDER BY lower(name), id');
    expect(params).toEqual(['c1']);
  });

  it('create() inserts for the client and returns the new type', async () => {
    const { repository, query } = setup();

    expect(await repository.create('c1', input)).toEqual({
      status: 'ok',
      documentType,
    });

    const [sql, params] = call(query);
    expect(sql).toContain('INSERT INTO client_doc_type');
    expect(params).toEqual(['c1', 'Invoice', 'record']);
  });

  it('create() reports a name taken in the same client', async () => {
    const { repository, query } = setup();
    query.mockRejectedValue({
      code: '23505',
      constraint: 'client_doc_type_name_key',
    });

    expect(await repository.create('c1', input)).toEqual({ status: 'taken' });
  });

  it('create() rethrows any other database error', async () => {
    const { repository, query } = setup();
    query.mockRejectedValue(new Error('boom'));

    await expect(repository.create('c1', input)).rejects.toThrow('boom');
  });

  it('update() only touches a type of the same client that is not archived (a case-only rename is a plain update)', async () => {
    const { repository, query } = setup();

    expect(
      await repository.update('c1', 't1', { ...input, name: 'INVOICE' }),
    ).toEqual({ status: 'ok', documentType });

    const [sql, params] = call(query);
    expect(sql).toContain('updated_at = now()');
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(params).toEqual(['c1', 't1', 'INVOICE', 'record']);
  });

  it('update() is not-found for another client or an archived type', async () => {
    const { repository } = setup([]);

    expect(await repository.update('c1', 't9', input)).toEqual({
      status: 'not-found',
    });
  });

  it('setEnabled() switches the flag inside the client, null when missing', async () => {
    const { repository, query } = setup();

    expect(await repository.setEnabled('c1', 't1', false)).toEqual(
      documentType,
    );
    const [sql, params] = call(query);
    expect(sql).toContain('SET enabled = $3, updated_at = now()');
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(params).toEqual(['c1', 't1', false]);

    const missing = setup([]);
    expect(await missing.repository.setEnabled('c1', 't9', true)).toBeNull();
  });

  it('archive() marks when and by whom, keeps the row, false when missing', async () => {
    const { repository, query } = setup([{ id: 't1' }]);

    expect(await repository.archive('c1', 't1', 'u1')).toBe(true);
    const [sql, params] = call(query);
    expect(sql).toContain('SET archived_at = now(), archived_by = $3');
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(sql).not.toContain('DELETE');
    expect(params).toEqual(['c1', 't1', 'u1']);

    const missing = setup([]);
    expect(await missing.repository.archive('c1', 't9', 'u1')).toBe(false);
  });
});
