import type { DatabaseService } from '../../database/database.service.js';
import { FormsRepository } from './forms.repository.js';

const definition = { schemaVersion: 1, tabs: [], conditions: [] };
const row = {
  id: 'r1',
  version: null,
  status: 'draft',
  definition,
  updated_at: new Date('2026-11-30T12:00:00.123Z'),
  updated_by_name: 'Ana García',
  published_at: null,
  published_by_name: null,
};
const form = {
  id: 'r1',
  version: null,
  status: 'draft',
  definition,
  updatedAt: row.updated_at,
  updatedByName: 'Ana García',
  publishedAt: null,
  publishedByName: null,
};

function setup(rows: unknown[] = [row]) {
  const query = vi.fn().mockResolvedValue({ rows });
  const repository = new FormsRepository({
    pool: { query },
  } as unknown as DatabaseService);
  return { repository, query };
}
const call = (query: ReturnType<typeof vi.fn>) =>
  query.mock.calls[0] as [string, unknown[]];

describe('FormsRepository', () => {
  it('draft() reads the draft of the type with the name of who last changed it', async () => {
    const { repository, query } = setup();

    expect(await repository.draft('t1')).toEqual(form);
    const [sql, params] = call(query);
    expect(sql).toContain("f.client_doc_type_id = $1 AND f.status = 'draft'");
    expect(sql).toContain('LEFT JOIN users u ON u.id = f.updated_by');
    expect(params).toEqual(['t1']);
  });

  it('draft() is null when there is none', async () => {
    expect(await setup([]).repository.draft('t1')).toBeNull();
  });

  it('latestPublished() takes the highest version', async () => {
    const { repository, query } = setup([
      { ...row, status: 'published', version: 3 },
    ]);

    expect((await repository.latestPublished('t1'))?.version).toBe(3);
    const [sql] = call(query);
    expect(sql).toContain(
      "f.status = 'published' ORDER BY f.version DESC LIMIT 1",
    );
  });

  it('byId() reads one version, whatever its status', async () => {
    const { repository, query } = setup([
      { ...row, status: 'published', version: 2 },
    ]);

    expect((await repository.byId('f1'))?.version).toBe(2);
    const [sql, params] = call(query);
    expect(sql).toContain('WHERE f.id = $1');
    expect(params).toEqual(['f1']);
  });

  it('byId() is null when there is no such version', async () => {
    const { repository } = setup([]);

    expect(await repository.byId('f9')).toBeNull();
  });

  it('publishedDefinitions() returns the definitions of every version, oldest first', async () => {
    const { repository, query } = setup([{ definition }, { definition }]);

    expect(await repository.publishedDefinitions('t1')).toEqual([
      definition,
      definition,
    ]);
    expect(call(query)[0]).toContain("status = 'published' ORDER BY version");
  });

  it('versions() lists version, date and publisher, newest first', async () => {
    const at = new Date('2026-11-30T12:00:00Z');
    const { repository } = setup([
      { version: 2, published_at: at, published_by_name: 'Ana' },
    ]);

    expect(await repository.versions('t1')).toEqual([
      { version: 2, publishedAt: at, publishedByName: 'Ana' },
    ]);
  });

  it('insertDraft() adds the draft, created and changed by the user', async () => {
    const { repository, query } = setup();

    expect(
      await repository.insertDraft('t1', definition as never, 'u1'),
    ).toEqual(form);
    const [sql, params] = call(query);
    expect(sql).toContain(
      "INSERT INTO client_doc_type_form (client_doc_type_id, status, definition, created_by, updated_by) VALUES ($1, 'draft', $2, $3, $3)",
    );
    expect(params).toEqual(['t1', JSON.stringify(definition), 'u1']);
  });

  it('insertDraft() is null when another draft appeared meanwhile (the one-draft index)', async () => {
    const { repository, query } = setup();
    query.mockRejectedValue({
      code: '23505',
      constraint: 'client_doc_type_form_draft_key',
    });

    expect(
      await repository.insertDraft('t1', definition as never, 'u1'),
    ).toBeNull();
  });

  it('updateDraft() only overwrites the draft the user saw (same updated_at, to the millisecond)', async () => {
    const { repository, query } = setup();
    const seen = new Date('2026-11-30T12:00:00.123Z');

    expect(
      await repository.updateDraft('t1', definition as never, seen, 'u2'),
    ).toEqual(form);
    const [sql, params] = call(query);
    expect(sql).toContain(
      'SET definition = $2, updated_by = $3, updated_at = now()',
    );
    expect(sql).toContain(
      "WHERE client_doc_type_id = $1 AND status = 'draft' AND date_trunc('milliseconds', updated_at) = $4",
    );
    expect(params).toEqual(['t1', JSON.stringify(definition), 'u2', seen]);
  });

  it('updateDraft() is null when the draft changed since', async () => {
    expect(
      await setup([]).repository.updateDraft(
        't1',
        definition as never,
        new Date(),
        'u2',
      ),
    ).toBeNull();
  });

  it('publish() turns the draft the user saw into the next version, in one statement', async () => {
    const { repository, query } = setup([
      { ...row, status: 'published', version: 1 },
    ]);
    const seen = new Date('2026-11-30T12:00:00.123Z');

    expect((await repository.publish('t1', seen, 'u1'))?.version).toBe(1);
    const [sql, params] = call(query);
    expect(sql).toContain(
      "SET status = 'published', version = (SELECT coalesce(max(version), 0) + 1 FROM client_doc_type_form WHERE client_doc_type_id = $1), published_by = $2, published_at = now()",
    );
    expect(sql).toContain("date_trunc('milliseconds', updated_at) = $3");
    expect(params).toEqual(['t1', 'u1', seen]);
  });

  it('publish() is null when the draft changed or someone published at the same time', async () => {
    expect(
      await setup([]).repository.publish('t1', new Date(), 'u1'),
    ).toBeNull();
    const { repository, query } = setup();
    query.mockRejectedValue({
      code: '23505',
      constraint: 'client_doc_type_form_version_key',
    });
    expect(await repository.publish('t1', new Date(), 'u1')).toBeNull();
  });

  it('rethrows other database errors', async () => {
    const { repository, query } = setup();
    query.mockRejectedValue(new Error('boom'));

    await expect(repository.publish('t1', new Date(), 'u1')).rejects.toThrow(
      'boom',
    );
  });
});
