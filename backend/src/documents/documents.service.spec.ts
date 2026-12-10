import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { processedKey } from './document-key.js';
import type { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';
import type { TikaClient } from './tika.client.js';

const UPLOADER = '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const SHA = createHash('sha256').update('bytes').digest('hex');

const event = {
  bucket: 'dms-docs',
  name: 'originals/acme-20261103-3f9a1c2b/mi-informe-1234abcd/Mi Informe.pdf',
  generation: '7',
  contentType: 'application/pdf',
  size: 1234,
  metadata: { 'uploaded-by': UPLOADER },
};

function setup(
  tikaResult = { title: 'Informe', content: 'Hola', metadata: {} },
) {
  const store = {
    download: vi.fn().mockResolvedValue(Buffer.from('bytes')),
    upload: vi.fn().mockResolvedValue(undefined),
    size: vi.fn().mockResolvedValue(null),
  };
  const extract = vi.fn().mockResolvedValue(tikaResult);
  const tika = { extract } as unknown as TikaClient;
  const landed = vi
    .fn()
    .mockResolvedValue({ result: 'updated', previousSha256: SHA });
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  const error = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  return {
    store,
    tika,
    extract,
    landed,
    warn,
    error,
    service: new DocumentsService(store, tika, {
      landed,
    } as unknown as DocumentsRepository),
  };
}

describe('DocumentsService.process', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes processed/<client>/<doc>/document.md with OKF content, in the same bucket as the original', async () => {
    const { service, store, extract } = setup();

    await service.process(event);

    expect(store.download).toHaveBeenCalledWith('dms-docs', event.name);
    expect(extract).toHaveBeenCalledWith(
      Buffer.from('bytes'),
      'application/pdf',
    );
    const [bucket, path, text] = store.upload.mock.calls[0] as string[];
    expect(bucket).toBe('dms-docs');
    expect(path).toBe(processedKey(event.name));
    expect(path).toBe(
      'processed/acme-20261103-3f9a1c2b/mi-informe-1234abcd/document.md',
    );
    expect(text).toContain('type: Document');
    expect(text).toContain(`resource: "gs://dms-docs/${event.name}"`);
    expect(text).toContain('title: "Informe"');
    expect(text.endsWith('---\nHola')).toBe(true);
  });

  it('updates the saved document with size, uploader and the sha256 of the bytes, before it reads the text', async () => {
    const { service, landed, extract, store } = setup();

    await service.process(event);

    expect(landed).toHaveBeenCalledWith({
      storagePath: event.name,
      sizeBytes: 1234,
      uploadedBy: UPLOADER,
      sha256: SHA,
    });
    expect(store.download.mock.invocationCallOrder[0]).toBeLessThan(
      landed.mock.invocationCallOrder[0]!,
    );
    expect(landed.mock.invocationCallOrder[0]).toBeLessThan(
      extract.mock.invocationCallOrder[0]!,
    );
  });

  it('warns when the sha256 the browser sent differs from the bytes, keeping the real one', async () => {
    const { service, landed, warn } = setup();
    landed.mockResolvedValue({
      result: 'updated',
      previousSha256: 'a'.repeat(64),
    });

    await service.process(event);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('sha256'));
  });

  it('processes a file with no saved document, without failing', async () => {
    const { service, landed, warn, store } = setup();
    landed.mockResolvedValue({ result: 'unknown', previousSha256: null });

    await service.process(event);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(event.name));
    expect(store.upload).toHaveBeenCalledTimes(1);
  });

  it('logs an error but does not fail when the real sha256 belongs to another document of the client', async () => {
    const { service, landed, error, store } = setup();
    landed.mockResolvedValue({
      result: 'sha-clash',
      previousSha256: 'a'.repeat(64),
    });

    await service.process(event);

    expect(error).toHaveBeenCalledWith(expect.stringContaining(event.name));
    expect(store.upload).toHaveBeenCalledTimes(1);
  });

  it('handles the same message twice (redelivery) the same way', async () => {
    const { service, landed } = setup();

    await service.process(event);
    await service.process(event);

    expect(landed).toHaveBeenCalledTimes(2);
    expect(landed.mock.calls[0]).toEqual(landed.mock.calls[1]);
  });

  it.each([
    ['no uploader', undefined],
    ['an uploader that is not an id', { 'uploaded-by': 'ana' }],
  ])(
    'does not update anything for a file with %s, but still processes it',
    async (_label, metadata) => {
      const { service, landed, store } = setup();

      await service.process({ ...event, metadata });

      expect(landed).not.toHaveBeenCalled();
      expect(store.upload).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects, and reads no text, when the database fails, so Pub/Sub retries', async () => {
    const { service, landed, extract } = setup();
    landed.mockRejectedValue(new Error('db down'));

    await expect(service.process(event)).rejects.toThrow('db down');
    expect(extract).not.toHaveBeenCalled();
  });

  it('falls back to the file name as title and still writes empty content', async () => {
    const { service, store } = setup({
      title: undefined as unknown as string,
      content: '',
      metadata: {},
    });

    await service.process(event);

    const text = (store.upload.mock.calls[0] as string[])[2] ?? '';
    expect(text).toContain('title: "Mi Informe.pdf"');
  });

  it.each(['download', 'upload'] as const)(
    'rejects when %s fails',
    async (step) => {
      const { service, store } = setup();
      store[step].mockRejectedValue(new Error('gcs down'));

      await expect(service.process(event)).rejects.toThrow('gcs down');
    },
  );

  it('rejects when Tika fails and writes nothing', async () => {
    const { service, store, extract } = setup();
    extract.mockRejectedValue(new Error('Tika answered 503'));

    await expect(service.process(event)).rejects.toThrow('503');
    expect(store.upload).not.toHaveBeenCalled();
  });
});
