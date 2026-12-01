import {
  parseOriginal,
  processedKey,
  docFolderForId,
  originalKeyForId,
} from './document-key.js';

describe('object keys of a client', () => {
  it.each(['日本語.pdf', '###.pdf'])(
    'falls back to "document-<id8>" for the unusable name "%s"',
    (name) => {
      expect(docFolderForId(name, '1234abcd-0000-4000-8000-000000000000')).toBe(
        'document-1234abcd',
      );
    },
  );

  it.each([
    'processed/a/b/document.md',
    'originals/a/file.pdf',
    'originals/a/b/c/file.pdf',
    'x.pdf',
  ])('has no processed key for "%s", which is not an original', (name) => {
    expect(processedKey(name)).toBeUndefined();
  });
});

describe('parseOriginal', () => {
  it('splits an original into its client folder, doc folder and file name', () => {
    expect(
      parseOriginal(
        'originals/acme-20261103-3f9a1c2b/report-9c1e47ab/Report Q3.pdf',
      ),
    ).toEqual({
      clientFolder: 'acme-20261103-3f9a1c2b',
      docFolder: 'report-9c1e47ab',
      fileName: 'Report Q3.pdf',
    });
  });

  it.each(['processed/a/b/document.md', 'originals/a/file.pdf', 'x.pdf'])(
    'is undefined for "%s", which is not an original',
    (name) => {
      expect(parseOriginal(name)).toBeUndefined();
    },
  );
});

describe('docFolderForId / originalKeyForId', () => {
  const id = '1234abcd-5678-4ef0-9abc-def012345678';

  it('names the folder of a document after its file and its id, so two documents may hold files with the same name', () => {
    expect(docFolderForId('Factura Ñ.pdf', id)).toBe('factura-n-1234abcd');
    expect(
      docFolderForId('Factura Ñ.pdf', 'ffff0000-0000-4000-8000-000000000000'),
    ).toBe('factura-n-ffff0000');
  });

  it('puts the original under originals/<client folder>/<doc folder>/<file>, which the worker parses back', () => {
    const key = originalKeyForId('acme-20261103-3f9a1c2b', 'Factura Ñ.pdf', id);

    expect(key).toBe(
      'originals/acme-20261103-3f9a1c2b/factura-n-1234abcd/Factura Ñ.pdf',
    );
    expect(processedKey(key)).toBe(
      'processed/acme-20261103-3f9a1c2b/factura-n-1234abcd/document.md',
    );
  });
});
