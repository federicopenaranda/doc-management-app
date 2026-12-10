import type { PutFile } from '../documents/document.model';
import type { AttachmentsApi } from './attachments-api';
import { AttachmentsState } from './attachments-state';
import { uploadAttachments } from './upload-attachments';

const file = (name: string) => new File(['x'], name, { type: 'application/pdf' });

function setup(status = 200) {
  const calls: string[] = [];
  const api = {
    announce: vi.fn(async (_d: string, input: { name: string }) => {
      calls.push(`announce ${input.name}`);
      return {
        id: `id-${input.name}`,
        upload: {
          url: `https://put/${input.name}`,
          headers: { 'Content-Type': 'application/pdf' },
        },
      };
    }),
    confirm: vi.fn(async (_d: string, id: string) => void calls.push(`confirm ${id}`)),
    remove: vi.fn(async (_d: string, id: string) => void calls.push(`remove ${id}`)),
  };
  const put = vi.fn<PutFile>(async (url) => {
    calls.push(`put ${url}`);
    return status;
  });
  return { api: api as unknown as AttachmentsApi, apiMocks: api, put, calls };
}

describe('uploadAttachments', () => {
  it('announces, uploads and confirms each new file, then removes the removed ones', async () => {
    const { api, put, calls } = setup();
    const state = new AttachmentsState();
    state.add('contract', [file('a.pdf')]);
    state.remove('old1');

    const failures = await uploadAttachments(api, put, 'd1', state);

    expect(failures).toBe(0);
    expect(calls).toEqual([
      'announce a.pdf',
      'put https://put/a.pdf',
      'confirm id-a.pdf',
      'remove old1',
    ]);
    expect(put.mock.calls[0]![1]).toEqual({ 'Content-Type': 'application/pdf' });
  });

  it('announces with the field key, name, content type and size of the file', async () => {
    const { api, apiMocks, put } = setup();
    const state = new AttachmentsState();
    state.add('contract', [file('a.pdf')]);

    await uploadAttachments(api, put, 'd1', state);

    expect(apiMocks.announce).toHaveBeenCalledWith('d1', {
      fieldKey: 'contract',
      name: 'a.pdf',
      contentType: 'application/pdf',
      size: 1,
    });
  });

  it('counts a failed upload, skips its confirm and still handles the other files and removals', async () => {
    const { api, apiMocks, put, calls } = setup();
    put.mockResolvedValueOnce(500);
    const state = new AttachmentsState();
    state.add('contract', [file('a.pdf'), file('b.pdf')]);
    state.remove('old1');

    const failures = await uploadAttachments(api, put, 'd1', state);

    expect(failures).toBe(1);
    expect(apiMocks.confirm).toHaveBeenCalledTimes(1);
    expect(calls).toContain('confirm id-b.pdf');
    expect(calls).not.toContain('confirm id-a.pdf');
    expect(calls).toContain('remove old1');
  });

  it('counts a request that throws, and a network failure of the upload', async () => {
    const { api, apiMocks, put } = setup();
    apiMocks.announce.mockRejectedValueOnce(new Error('boom'));
    put.mockRejectedValueOnce(new Error('offline'));
    const state = new AttachmentsState();
    state.add('contract', [file('a.pdf'), file('b.pdf')]);
    state.remove('old1');
    apiMocks.remove.mockRejectedValueOnce(new Error('boom'));

    expect(await uploadAttachments(api, put, 'd1', state)).toBe(3);
  });
});
