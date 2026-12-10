import type { DatabaseService } from '../database/database.service.js';
import { AttachmentsRepository } from './attachments.repository.js';

function setup(rows: unknown[] = []) {
  const query = vi.fn().mockResolvedValue({ rows, rowCount: rows.length });
  return {
    query,
    repository: new AttachmentsRepository({
      pool: { query },
    } as unknown as DatabaseService),
  };
}
const sqlOf = (query: ReturnType<typeof vi.fn>) =>
  (query.mock.calls[0] as [string, unknown[]])[0];
const paramsOf = (query: ReturnType<typeof vi.fn>) =>
  (query.mock.calls[0] as [string, unknown[]])[1];

const row = {
  id: 'a1',
  field_key: 'contract',
  file_name: 'c.pdf',
  content_type: 'application/pdf',
  size_bytes: '2048',
  storage_path: 'attachments/x/d1/contract/a1/c.pdf',
  confirmed: true,
};

describe('AttachmentsRepository', () => {
  it('creates a row for a new, unconfirmed attachment', async () => {
    const { repository, query } = setup();

    await repository.create({
      id: 'a1',
      documentId: 'd1',
      fieldKey: 'contract',
      name: 'c.pdf',
      contentType: 'application/pdf',
      sizeBytes: 2048,
      storagePath: 'attachments/x/d1/contract/a1/c.pdf',
      createdBy: 'u1',
    });

    expect(sqlOf(query)).toMatch(/^INSERT INTO document_attachment/);
    expect(paramsOf(query)).toEqual([
      'a1',
      'd1',
      'contract',
      'c.pdf',
      'application/pdf',
      2048,
      'attachments/x/d1/contract/a1/c.pdf',
      'u1',
    ]);
  });

  it('lists the active attachments of a document, oldest first, with sizes as numbers', async () => {
    const { repository, query } = setup([row]);

    expect(await repository.activeOf('d1')).toEqual([
      {
        id: 'a1',
        fieldKey: 'contract',
        name: 'c.pdf',
        contentType: 'application/pdf',
        sizeBytes: 2048,
        confirmed: true,
        storagePath: 'attachments/x/d1/contract/a1/c.pdf',
      },
    ]);
    expect(sqlOf(query)).toContain('removed_at IS NULL');
    expect(sqlOf(query)).toContain('confirmed_at IS NOT NULL AS confirmed');
    expect(sqlOf(query)).toContain('ORDER BY created_at');
    expect(paramsOf(query)).toEqual(['d1']);
  });

  it('counts the active attachments of a field', async () => {
    const { repository, query } = setup([{ count: 3 }]);

    expect(await repository.activeCount('d1', 'contract')).toBe(3);
    expect(sqlOf(query)).toContain('removed_at IS NULL');
    expect(paramsOf(query)).toEqual(['d1', 'contract']);
  });

  it('finds an active attachment of that document, or null', async () => {
    const found = setup([row]);
    expect((await found.repository.find('d1', 'a1'))?.id).toBe('a1');
    expect(sqlOf(found.query)).toContain('document_id = $1 AND id = $2');
    expect(sqlOf(found.query)).toContain('removed_at IS NULL');

    expect(await setup([]).repository.find('d1', 'a9')).toBeNull();
  });

  it('confirms with the real size', async () => {
    const { repository, query } = setup();

    await repository.confirm('a1', 4096);

    expect(sqlOf(query)).toMatch(
      /^UPDATE document_attachment SET confirmed_at = now\(\), size_bytes = \$2/,
    );
    expect(paramsOf(query)).toEqual(['a1', 4096]);
  });

  it('removes by marking who and when; nothing is deleted', async () => {
    const { repository, query } = setup();

    await repository.remove('a1', 'u1');

    expect(sqlOf(query)).toMatch(
      /^UPDATE document_attachment SET removed_at = now\(\), removed_by = \$2/,
    );
    expect(sqlOf(query)).not.toMatch(/DELETE/);
    expect(paramsOf(query)).toEqual(['a1', 'u1']);
  });
});
