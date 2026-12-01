import type { DatabaseService } from '../database/database.service.js';
import {
  DocumentsRepository,
  DuplicateFileError,
} from './documents.repository.js';

const entry = {
  clientFolder: 'acme-20261103-3f9a1c2b',
  storagePath: 'originals/acme-20261103-3f9a1c2b/report-9c1e47ab/Report.pdf',
  originalName: 'Report.pdf',
  sizeBytes: 1234,
  uploadedBy: '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11',
};

function setup(rows: unknown[] = [{ id: 'd1' }]) {
  const query = vi.fn().mockResolvedValue({ rows });
  return {
    query,
    repository: new DocumentsRepository({
      pool: { query },
    } as unknown as DatabaseService),
  };
}

describe('DocumentsRepository.record', () => {
  it('adds the document of the client that owns the folder, with bound parameters', async () => {
    const { repository, query } = setup();

    expect(await repository.record(entry)).toBe(true);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/^INSERT INTO documents/);
    expect(sql).toContain('FROM clients WHERE storage_folder = $1');
    expect(params).toEqual([
      entry.clientFolder,
      entry.storagePath,
      entry.originalName,
      entry.sizeBytes,
      entry.uploadedBy,
    ]);
  });

  it('updates the size and the update time when the same path arrives again (a redelivered message)', async () => {
    const { repository, query } = setup();

    await repository.record(entry);

    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain('ON CONFLICT (storage_path) DO UPDATE');
    expect(sql).toContain('updated_at = now()');
    expect(sql).not.toContain('created_at =');
  });

  it('is false when no client has that folder, so nothing was recorded', async () => {
    const { repository } = setup([]);

    expect(await repository.record(entry)).toBe(false);
  });
});

describe('DocumentsRepository.listForClient', () => {
  it('lists the documents of one client, newest first, with the size as a number', async () => {
    const created = new Date('2026-11-20T12:00:00Z');
    const { repository, query } = setup([
      {
        id: 'd1',
        original_name: 'Report.pdf',
        size_bytes: '1234',
        created_at: created,
      },
    ]);

    expect(await repository.listForClient('c1')).toEqual([
      { id: 'd1', name: 'Report.pdf', sizeBytes: 1234, createdAt: created },
    ]);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('WHERE client_id = $1');
    expect(sql).toContain('ORDER BY created_at DESC');
    expect(params).toEqual(['c1']);
  });
});

describe('DocumentsRepository.pathOf', () => {
  it('gives the storage path of a document, only when it belongs to that client', async () => {
    const { repository, query } = setup([
      { storage_path: 'originals/a/b/c.pdf' },
    ]);

    expect(await repository.pathOf('d1', 'c1')).toBe('originals/a/b/c.pdf');

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('WHERE id = $1 AND client_id = $2');
    expect(params).toEqual(['d1', 'c1']);
  });

  it('is null for a document of another client or one that does not exist', async () => {
    const { repository } = setup([]);

    expect(await repository.pathOf('d1', 'c1')).toBeNull();
  });
});

describe('DocumentsRepository.create', () => {
  const newEntry = {
    id: 'd1',
    clientId: 'c1',
    typeId: 't1',
    formId: 'f1',
    values: { amount: 10 },
    createdBy: 'u1',
    storagePath: 'originals/acme/report-d1000000/Report.pdf',
    originalName: 'Report.pdf',
    sha256: 'a'.repeat(64),
  };

  it('inserts the record with its values as json and the creator as last editor, size left empty', async () => {
    const { repository, query } = setup();

    await repository.create(newEntry);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/^INSERT INTO documents/);
    expect(sql).not.toContain('size_bytes');
    expect(params).toEqual([
      'd1',
      'c1',
      't1',
      'f1',
      '{"amount":10}',
      'u1',
      'originals/acme/report-d1000000/Report.pdf',
      'Report.pdf',
      'a'.repeat(64),
    ]);
  });

  it('throws DuplicateFileError when the client already holds that sha256', async () => {
    const { repository, query } = setup();
    query.mockRejectedValueOnce(
      Object.assign(new Error('duplicate'), {
        code: '23505',
        constraint: 'documents_client_sha256_key',
      }),
    );

    await expect(repository.create(newEntry)).rejects.toBeInstanceOf(
      DuplicateFileError,
    );
  });

  it('lets any other database error through', async () => {
    const { repository, query } = setup();
    query.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { code: '23503' }),
    );

    await expect(repository.create(newEntry)).rejects.toThrow('boom');
  });
});

describe('DocumentsRepository.bySha256', () => {
  it('finds the document of the client holding that file, with its type name', async () => {
    const createdAt = new Date('2026-12-01T10:00:00Z');
    const { repository, query } = setup([
      { id: 'd9', type_name: 'Invoice', created_at: createdAt },
    ]);

    expect(await repository.bySha256('c1', 'b'.repeat(64))).toEqual({
      id: 'd9',
      typeName: 'Invoice',
      createdAt,
    });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('d.client_id = $1 AND d.sha256 = $2');
    expect(sql).toContain('LEFT JOIN client_doc_type');
    expect(params).toEqual(['c1', 'b'.repeat(64)]);
  });

  it('is null when no document holds it', async () => {
    const { repository } = setup([]);

    expect(await repository.bySha256('c1', 'b'.repeat(64))).toBeNull();
  });
});
