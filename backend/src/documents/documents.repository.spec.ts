import type { DatabaseService } from '../database/database.service.js';
import {
  DocumentsRepository,
  DuplicateFileError,
} from './documents.repository.js';

const landedInput = {
  storagePath: 'originals/acme-20261103-3f9a1c2b/report-9c1e47ab/Report.pdf',
  sizeBytes: 1234,
  uploadedBy: '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11',
  sha256: 'd'.repeat(64),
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

describe('DocumentsRepository.landed', () => {
  it('updates the document saved with that path (size, uploader, sha256) and returns the sha256 it had', async () => {
    const { repository, query } = setup([{ previous_sha256: 'a'.repeat(64) }]);

    expect(await repository.landed(landedInput)).toEqual({
      result: 'updated',
      previousSha256: 'a'.repeat(64),
    });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/^UPDATE documents/);
    expect(sql).toContain('storage_path = $1');
    expect(sql).toContain('sha256 = $4');
    expect(sql).not.toMatch(/INSERT/);
    expect(params).toEqual([
      landedInput.storagePath,
      1234,
      landedInput.uploadedBy,
      'd'.repeat(64),
    ]);
  });

  it('is unknown when no document has that path', async () => {
    const { repository } = setup([]);

    expect(await repository.landed(landedInput)).toEqual({
      result: 'unknown',
      previousSha256: null,
    });
  });

  it('keeps the stored sha256 when the real one belongs to another document of the client', async () => {
    const { repository, query } = setup([{ previous_sha256: 'a'.repeat(64) }]);
    query.mockRejectedValueOnce(
      Object.assign(new Error('dup'), {
        code: '23505',
        constraint: 'documents_client_sha256_key',
      }),
    );

    expect(await repository.landed(landedInput)).toEqual({
      result: 'sha-clash',
      previousSha256: 'a'.repeat(64),
    });
    const [sql, params] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).not.toContain('sha256 = $4');
    expect(params).toHaveLength(3);
  });
});

describe('DocumentsRepository.listForClient', () => {
  const created = new Date('2026-11-20T12:00:00Z');
  const row = {
    id: 'd1',
    type_name: 'Invoice',
    original_name: 'Report.pdf',
    size_bytes: '1234',
    created_by_name: 'Ana García',
    created_at: created,
  };

  it('lists the documents of one client, newest first, with type, file, size as a number and creator', async () => {
    const { repository, query } = setup([row]);

    expect(await repository.listForClient('c1')).toEqual([
      {
        id: 'd1',
        typeName: 'Invoice',
        name: 'Report.pdf',
        sizeBytes: 1234,
        createdByName: 'Ana García',
        createdAt: created,
      },
    ]);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('WHERE d.client_id = $1');
    expect(sql).toContain('ORDER BY d.created_at DESC');
    expect(sql).toContain(
      'LEFT JOIN client_doc_type t ON t.id = d.client_doc_type_id',
    );
    // Documents uploaded before this have no creator: their uploader is shown instead.
    expect(sql).toContain(
      'LEFT JOIN users c ON c.id = coalesce(d.created_by, d.uploaded_by)',
    );
    expect(params).toEqual(['c1']);
  });

  it('keeps nulls for a document with no type, no file, or a file not received yet', async () => {
    const { repository } = setup([
      {
        ...row,
        type_name: null,
        original_name: null,
        size_bytes: null,
        created_by_name: null,
      },
    ]);

    expect(await repository.listForClient('c1')).toEqual([
      {
        id: 'd1',
        typeName: null,
        name: null,
        sizeBytes: null,
        createdByName: null,
        createdAt: created,
      },
    ]);
  });
});

describe('DocumentsRepository.pathOf', () => {
  it('gives the storage path of a document, only when it belongs to that client and its file has landed', async () => {
    const { repository, query } = setup([
      { storage_path: 'originals/a/b/c.pdf' },
    ]);

    expect(await repository.pathOf('d1', 'c1')).toBe('originals/a/b/c.pdf');

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('WHERE id = $1 AND client_id = $2');
    expect(sql).toContain('size_bytes IS NOT NULL');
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

describe('DocumentsRepository.releaseStaleSha256', () => {
  it('clears the hash of documents of the client whose file never arrived within the 15-minute upload link', async () => {
    const { repository, query } = setup([]);

    await repository.releaseStaleSha256('c1', 'e'.repeat(64));

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/^UPDATE documents SET sha256 = NULL/);
    expect(sql).toContain('client_id = $1 AND sha256 = $2');
    expect(sql).toContain('size_bytes IS NULL');
    expect(sql).toContain("created_at < now() - interval '15 minutes'");
    expect(params).toEqual(['c1', 'e'.repeat(64)]);
  });
});

describe('DocumentsRepository editing', () => {
  it('forEdit() reads a typed document of that client with its form version', async () => {
    const { repository, query } = setup([
      {
        id: 'd1',
        type_id: 't1',
        type_name: 'Invoice',
        form_id: 'f1',
        values: { a: 1 },
      },
    ]);

    expect(await repository.forEdit('d1', 'c1')).toEqual({
      id: 'd1',
      typeId: 't1',
      typeName: 'Invoice',
      formId: 'f1',
      values: { a: 1 },
    });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('JOIN client_doc_type');
    expect(sql).toContain('d.id = $1 AND d.client_id = $2');
    expect(sql).toContain('d.client_doc_type_form_id IS NOT NULL');
    expect(params).toEqual(['d1', 'c1']);
  });

  it('forEdit() is null for a document of another client or without a type', async () => {
    const { repository } = setup([]);

    expect(await repository.forEdit('d1', 'c2')).toBeNull();
  });

  it('updateValues() changes only the values and who/when, scoped to the client', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    const repository = new DocumentsRepository({
      pool: { query },
    } as unknown as DatabaseService);

    expect(await repository.updateValues('d1', 'c1', { a: 1 }, 'u1')).toBe(
      true,
    );
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('UPDATE documents SET "values" = $3');
    expect(sql).toContain('updated_by = $4');
    expect(sql).toContain('updated_at = now()');
    expect(sql).toContain('WHERE id = $1 AND client_id = $2');
    expect(sql).not.toMatch(/sha256|storage_path|original_name/);
    expect(params).toEqual(['d1', 'c1', '{"a":1}', 'u1']);
  });

  it('updateValues() is false when no document of that client matches', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const repository = new DocumentsRepository({
      pool: { query },
    } as unknown as DatabaseService);

    expect(await repository.updateValues('d1', 'c2', {}, 'u1')).toBe(false);
  });
});
