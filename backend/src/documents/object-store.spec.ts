import type { Storage } from '@google-cloud/storage';
import { gcsObjectStore } from './object-store.js';

const storageWith = (getMetadata: () => Promise<unknown>) =>
  ({
    bucket: () => ({ file: () => ({ getMetadata }) }),
  }) as unknown as Storage;

describe('gcsObjectStore.size', () => {
  it('answers the size of an object in bytes', async () => {
    const store = gcsObjectStore(storageWith(async () => [{ size: '2048' }]));

    expect(await store.size('b', 'x')).toBe(2048);
  });

  it('answers null when the object does not exist', async () => {
    const store = gcsObjectStore(
      storageWith(async () => {
        throw Object.assign(new Error('No such object'), { code: 404 });
      }),
    );

    expect(await store.size('b', 'x')).toBeNull();
  });

  it('lets any other failure through', async () => {
    const store = gcsObjectStore(
      storageWith(async () => {
        throw Object.assign(new Error('denied'), { code: 403 });
      }),
    );

    await expect(store.size('b', 'x')).rejects.toThrow('denied');
  });
});
