import { Storage } from '@google-cloud/storage';
import type { ObjectStore } from './document.model.js';

export const OBJECT_STORE = Symbol('OBJECT_STORE');

export function gcsObjectStore(storage = new Storage()): ObjectStore {
  return {
    async download(bucket, name) {
      const [bytes] = await storage.bucket(bucket).file(name).download();
      return bytes;
    },
    async size(bucket, name) {
      try {
        const [metadata] = await storage
          .bucket(bucket)
          .file(name)
          .getMetadata();
        return Number(metadata.size);
      } catch (error) {
        if ((error as { code?: number }).code === 404) return null;
        throw error;
      }
    },
    async upload(bucket, path, text) {
      await storage.bucket(bucket).file(path).save(text, {
        contentType: 'text/markdown; charset=utf-8',
        resumable: false,
      });
    },
  };
}
