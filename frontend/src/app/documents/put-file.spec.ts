import { putWithProgress } from './put-file';

interface FakeProgressEvent {
  lengthComputable: boolean;
  loaded: number;
  total: number;
}
class FakeXhr {
  static last: FakeXhr;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  upload: { onprogress: ((e: FakeProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
}

describe('putWithProgress', () => {
  beforeEach(() => vi.stubGlobal('XMLHttpRequest', FakeXhr));
  afterEach(() => vi.unstubAllGlobals());

  it('PUTs the file with the given headers and reports progress in percent', async () => {
    const file = new File(['12345678'], 'a.txt');
    const progress: number[] = [];

    const result = putWithProgress(
      'https://signed',
      { 'Content-Type': 'text/plain', 'x-goog-if-generation-match': '0' },
      file,
      (p) => progress.push(p),
    );

    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('PUT');
    expect(xhr.url).toBe('https://signed');
    expect(xhr.headers).toEqual({
      'Content-Type': 'text/plain',
      'x-goog-if-generation-match': '0',
    });
    expect(xhr.body).toBe(file);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 2, total: 8 });
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 });
    xhr.status = 200;
    xhr.onload?.();
    await expect(result).resolves.toBe(200);
    expect(progress).toEqual([25]);
  });

  it('resolves the status of an HTTP error (the caller decides what 412 means)', async () => {
    const result = putWithProgress('https://signed', {}, new File(['x'], 'a'), () => undefined);

    FakeXhr.last.status = 412;
    FakeXhr.last.onload?.();

    await expect(result).resolves.toBe(412);
  });

  it('rejects on a network error', async () => {
    const result = putWithProgress('https://signed', {}, new File(['x'], 'a'), () => undefined);

    FakeXhr.last.onerror?.();

    await expect(result).rejects.toThrow();
  });
});
