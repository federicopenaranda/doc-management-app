import { InjectionToken } from '@angular/core';
import type { PutFile } from './document.model';

/** XMLHttpRequest, because fetch cannot report upload progress. */
export const putWithProgress: PutFile = (url, headers, file, onProgress) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => resolve(xhr.status);
    xhr.onerror = () => reject(new Error('Network error while uploading'));
    xhr.onabort = () => reject(new Error('Upload aborted'));
    xhr.send(file);
  });

/** Swapped in tests for a fake PUT. */
export const PUT_FILE = new InjectionToken<PutFile>('PUT_FILE', {
  factory: () => putWithProgress,
});
