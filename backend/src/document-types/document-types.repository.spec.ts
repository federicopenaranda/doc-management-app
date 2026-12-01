import type { DatabaseService } from '../database/database.service.js';
import { DocumentTypesRepository } from './document-types.repository.js';

const row = {
  id: 't1',
  name: 'Invoice',
  document_type: 'record',
  enabled: true,
  created_at: new Date('2026-11-30T12:00:00Z'),
  updated_at: new Date('2026-11-30T12:00:00Z'),
  created_by_name: 'Ana García',
  updated_by_name: 'Luis Pérez',
  has_published_form: true,
};
const documentType = {
  id: 't1',
  name: 'Invoice',
  documentType: 'record',
  enabled: true,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdByName: 'Ana García',
  updatedByName: 'Luis Pérez',
  hasPublishedForm: true,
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
    expect(sql).toContain('WHERE t.client_id = $1 AND t.archived_at IS NULL');
    expect(sql).toContain('ORDER BY lower(t.name), t.id');
    expect(params).toEqual(['c1']);
  });

  it('names who created and who last changed a type (first and last name, the email when both are empty)', async () => {
    const { repository, query } = setup();

    await repository.list('c1');

    const [sql] = call(query);
    expect(sql).toContain('LEFT JOIN users c ON c.id = t.created_by');
    expect(sql).toContain('LEFT JOIN users u ON u.id = t.updated_by');
    expect(sql).toContain(
      "coalesce(nullif(trim(c.first_name || ' ' || c.last_name), ''), c.email) AS created_by_name",
    );
  });

  it('says whether a type has a published form version', async () => {
    const { repository, query } = setup([
      { ...row, has_published_form: false },
    ]);

    expect((await repository.list('c1'))[0]?.hasPublishedForm).toBe(false);
    expect(call(query)[0]).toContain(
      "EXISTS (SELECT 1 FROM client_doc_type_form f WHERE f.client_doc_type_id = t.id AND f.status = 'published') AS has_published_form",
    );
  });

  it('maps a type nobody is recorded for (made before the columns existed) to null names', async () => {
    const { repository } = setup([
      { ...row, created_by_name: null, updated_by_name: null },
    ]);

    expect(await repository.list('c1')).toEqual([
      { ...documentType, createdByName: null, updatedByName: null },
    ]);
  });

  it('create() inserts for the client and returns the new type', async () => {
    const { repository, query } = setup();

    expect(await repository.create('c1', input, 'u1')).toEqual({
      status: 'ok',
      documentType,
    });

    const [sql, params] = call(query);
    expect(sql).toContain(
      'INSERT INTO client_doc_type (client_id, name, document_type, created_by, updated_by) VALUES ($1, $2, $3, $4, $4)',
    );
    expect(sql).toContain('LEFT JOIN users c ON c.id = t.created_by');
    expect(params).toEqual(['c1', 'Invoice', 'record', 'u1']);
  });

  it('create() reports a name taken in the same client', async () => {
    const { repository, query } = setup();
    query.mockRejectedValue({
      code: '23505',
      constraint: 'client_doc_type_name_key',
    });

    expect(await repository.create('c1', input, 'u1')).toEqual({
      status: 'taken',
    });
  });

  it('create() rethrows any other database error', async () => {
    const { repository, query } = setup();
    query.mockRejectedValue(new Error('boom'));

    await expect(repository.create('c1', input, 'u1')).rejects.toThrow('boom');
  });

  it('update() only touches a type of the same client that is not archived (a case-only rename is a plain update)', async () => {
    const { repository, query } = setup();

    expect(
      await repository.update('c1', 't1', { ...input, name: 'INVOICE' }, 'u2'),
    ).toEqual({ status: 'ok', documentType });

    const [sql, params] = call(query);
    expect(sql).toContain('updated_at = now(), updated_by = $5');
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(params).toEqual(['c1', 't1', 'INVOICE', 'record', 'u2']);
  });

  it('update() is not-found for another client or an archived type', async () => {
    const { repository } = setup([]);

    expect(await repository.update('c1', 't9', input, 'u2')).toEqual({
      status: 'not-found',
    });
  });

  it('setEnabled() switches the flag inside the client, null when missing', async () => {
    const { repository, query } = setup();

    expect(await repository.setEnabled('c1', 't1', false, 'u2')).toEqual(
      documentType,
    );
    const [sql, params] = call(query);
    expect(sql).toContain(
      'SET enabled = $3, updated_at = now(), updated_by = $4',
    );
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(params).toEqual(['c1', 't1', false, 'u2']);

    const missing = setup([]);
    expect(
      await missing.repository.setEnabled('c1', 't9', true, 'u2'),
    ).toBeNull();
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

  it('exists() is true only for a type of the client that is not archived', async () => {
    const { repository, query } = setup([{ id: 't1' }]);

    expect(await repository.exists('c1', 't1')).toBe(true);
    const [sql, params] = call(query);
    expect(sql).toContain(
      'WHERE id = $2 AND client_id = $1 AND archived_at IS NULL',
    );
    expect(params).toEqual(['c1', 't1']);
    expect(await setup([]).repository.exists('c1', 't9')).toBe(false);
  });
});

describe('DocumentTypesRepository.forEntry', () => {
  it('returns name and enabled of a type of the client that is not archived', async () => {
    const { repository, query } = setup([
      { id: 't1', name: 'Invoice', enabled: false },
    ]);

    expect(await repository.forEntry('c1', 't1')).toEqual({
      id: 't1',
      name: 'Invoice',
      enabled: false,
    });
    const [sql, params] = call(query);
    expect(sql).toContain('client_id = $1 AND archived_at IS NULL');
    expect(params).toEqual(['c1', 't1']);
  });

  it('is null for a type that is not there', async () => {
    const { repository } = setup([]);

    expect(await repository.forEntry('c1', 't1')).toBeNull();
  });
});
