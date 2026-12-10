import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { UsersRepository } from '../auth/users.repository.js';
import type { Env } from '../config/env.validation.js';
import type { FormDefinition } from '../document-types/forms/form.model.js';
import type { FormsRepository } from '../document-types/forms/forms.repository.js';
import type { UrlSigner } from '../uploads/upload.model.js';
import type { Attachment } from './attachment.model.js';
import type { AttachmentsRepository } from './attachments.repository.js';
import { AttachmentsService } from './attachments.service.js';
import type { ObjectStore } from './document.model.js';
import type { DocumentsRepository } from './documents.repository.js';

const MB = 1024 * 1024;
const NOW = new Date('2026-12-10T10:00:00Z');
const definition: FormDefinition = {
  schemaVersion: 1,
  tabs: [
    {
      id: 't_1',
      label: 'General',
      fields: [
        {
          id: 'f_1',
          key: 'number',
          type: 'text',
          label: 'Number',
          helpText: null,
          required: false,
          default: null,
          applyToCreated: false,
          settings: { minLength: null, maxLength: 30 },
        },
        {
          id: 'f_2',
          key: 'contract',
          type: 'file',
          label: 'Contract',
          helpText: null,
          required: false,
          default: null,
          applyToCreated: false,
          settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 2 },
        },
      ],
    },
  ],
  conditions: [],
};
const stored: Attachment = {
  id: 'a1',
  fieldKey: 'contract',
  name: 'c.pdf',
  contentType: 'application/pdf',
  sizeBytes: 1000,
  confirmed: false,
  storagePath: 'attachments/acme/d1/contract/a1/c.pdf',
};
const input = (over: object = {}) => ({
  fieldKey: 'contract',
  name: 'c.pdf',
  contentType: 'application/pdf',
  size: 1000,
  ...over,
});

function setup() {
  const users = {
    documentsAccessOf: vi
      .fn()
      .mockResolvedValue({ clientId: 'c1', storageFolder: 'acme' }),
  };
  const documents = {
    forEdit: vi.fn().mockResolvedValue({
      id: 'd1',
      typeId: 't1',
      typeName: 'Invoice',
      formId: 'form1',
      values: {},
    }),
  };
  const forms = {
    byId: vi.fn().mockResolvedValue({ id: 'form1', version: 1, definition }),
  };
  const attachments = {
    create: vi.fn().mockResolvedValue(undefined),
    activeCount: vi.fn().mockResolvedValue(0),
    find: vi.fn().mockResolvedValue(stored),
    confirm: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const signer = {
    sign: vi.fn().mockResolvedValue('https://signed-put'),
    signRead: vi.fn().mockResolvedValue('https://signed-read'),
  };
  const store = { size: vi.fn().mockResolvedValue(1000) };
  const service = new AttachmentsService(
    users as unknown as UsersRepository,
    documents as unknown as DocumentsRepository,
    forms as unknown as FormsRepository,
    attachments as unknown as AttachmentsRepository,
    signer as unknown as UrlSigner,
    { get: () => 'bucket-1' } as unknown as ConfigService<Env, true>,
    () => NOW,
    store as unknown as ObjectStore,
  );
  return { service, users, documents, forms, attachments, signer, store };
}

const codeOf = async (promise: Promise<unknown>) => {
  const error = (await promise.catch((e: unknown) => e)) as HttpException;
  const errors = (error.getResponse() as { errors: { errorCode: string }[] })
    .errors;
  return errors[0]?.errorCode;
};

describe('AttachmentsService access', () => {
  it('is forbidden for a user who cannot add documents', async () => {
    const { service, users } = setup();
    users.documentsAccessOf.mockResolvedValue(null);

    await expect(service.announce('u1', 'd1', input())).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.confirm('u1', 'd1', 'a1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.remove('u1', 'd1', 'a1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.viewUrl('u1', 'd1', 'a1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('is not found for a document of another client or without a type', async () => {
    const { service, documents, attachments } = setup();
    documents.forEdit.mockResolvedValue(null);

    await expect(service.announce('u1', 'd1', input())).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.confirm('u1', 'd1', 'a1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.remove('u1', 'd1', 'a1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.viewUrl('u1', 'd1', 'a1')).rejects.toThrow(
      NotFoundException,
    );
    expect(documents.forEdit).toHaveBeenCalledWith('d1', 'c1');
    expect(attachments.create).not.toHaveBeenCalled();
  });

  it('is not found for an attachment that is not an active one of that document', async () => {
    const { service, attachments } = setup();
    attachments.find.mockResolvedValue(null);

    await expect(service.confirm('u1', 'd1', 'a9')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.remove('u1', 'd1', 'a9')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.viewUrl('u1', 'd1', 'a9')).rejects.toThrow(
      NotFoundException,
    );
    expect(attachments.find).toHaveBeenCalledWith('d1', 'a9');
    expect(attachments.remove).not.toHaveBeenCalled();
  });
});

describe('AttachmentsService.announce', () => {
  it('saves the attachment and answers a signed PUT of 15 minutes for its own path', async () => {
    const { service, attachments, signer } = setup();

    const result = await service.announce('u1', 'd1', input());

    const created = attachments.create.mock.calls[0]![0] as {
      id: string;
      storagePath: string;
    };
    expect(created).toMatchObject({
      documentId: 'd1',
      fieldKey: 'contract',
      name: 'c.pdf',
      contentType: 'application/pdf',
      sizeBytes: 1000,
      createdBy: 'u1',
    });
    expect(created.storagePath).toBe(
      `attachments/acme/d1/contract/${created.id}/c.pdf`,
    );
    expect(signer.sign).toHaveBeenCalledWith(
      'bucket-1',
      created.storagePath,
      'application/pdf',
      new Date(NOW.getTime() + 15 * 60 * 1000),
      {},
    );
    expect(result).toEqual({
      id: created.id,
      upload: {
        url: 'https://signed-put',
        headers: {
          'Content-Type': 'application/pdf',
          'x-goog-if-generation-match': '0',
        },
      },
    });
  });

  it('refuses a field that is not in the form of the document, or is not a file field', async () => {
    const { service, attachments } = setup();

    expect(
      await codeOf(service.announce('u1', 'd1', input({ fieldKey: 'zzz' }))),
    ).toBe('unknown-field');
    expect(
      await codeOf(service.announce('u1', 'd1', input({ fieldKey: 'number' }))),
    ).toBe('unknown-field');
    expect(attachments.create).not.toHaveBeenCalled();
  });

  it('refuses a kind the field does not accept', async () => {
    const { service } = setup();

    expect(
      await codeOf(
        service.announce('u1', 'd1', input({ contentType: 'image/png' })),
      ),
    ).toBe('invalid-type');
  });

  it('refuses a file over the size of the field, and accepts one exactly at it', async () => {
    const { service } = setup();

    expect(
      await codeOf(service.announce('u1', 'd1', input({ size: MB + 1 }))),
    ).toBe('too-large');
    await expect(
      service.announce('u1', 'd1', input({ size: MB })),
    ).resolves.toBeDefined();
  });

  it('refuses one more file when the field already holds its maximum', async () => {
    const { service, attachments } = setup();
    attachments.activeCount.mockResolvedValue(2);

    expect(await codeOf(service.announce('u1', 'd1', input()))).toBe(
      'too-many',
    );
    expect(attachments.activeCount).toHaveBeenCalledWith('d1', 'contract');
    attachments.activeCount.mockResolvedValue(1);
    await expect(service.announce('u1', 'd1', input())).resolves.toBeDefined();
  });

  it('answers 400 for every refusal', async () => {
    const { service } = setup();

    await expect(
      service.announce('u1', 'd1', input({ fieldKey: 'zzz' })),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('AttachmentsService.confirm', () => {
  it('stores the real size once the object is in the bucket', async () => {
    const { service, attachments, store } = setup();
    store.size.mockResolvedValue(1500);

    await service.confirm('u1', 'd1', 'a1');

    expect(store.size).toHaveBeenCalledWith('bucket-1', stored.storagePath);
    expect(attachments.confirm).toHaveBeenCalledWith('a1', 1500);
  });

  it('says it was not received when the object is not there', async () => {
    const { service, attachments, store } = setup();
    store.size.mockResolvedValue(null);

    const promise = service.confirm('u1', 'd1', 'a1');

    await expect(promise).rejects.toThrow(ConflictException);
    expect(await codeOf(service.confirm('u1', 'd1', 'a1'))).toBe(
      'not-received',
    );
    expect(attachments.confirm).not.toHaveBeenCalled();
  });

  it('refuses an object bigger than the field allows and marks it removed', async () => {
    const { service, attachments, store } = setup();
    store.size.mockResolvedValue(MB + 1);

    expect(await codeOf(service.confirm('u1', 'd1', 'a1'))).toBe('too-large');
    expect(attachments.remove).toHaveBeenCalledWith('a1', 'u1');
    expect(attachments.confirm).not.toHaveBeenCalled();
  });
});

describe('AttachmentsService.remove and viewUrl', () => {
  it('removes an attachment, confirmed or not', async () => {
    const { service, attachments } = setup();

    await service.remove('u1', 'd1', 'a1');

    expect(attachments.remove).toHaveBeenCalledWith('a1', 'u1');
  });

  it('opens only a confirmed attachment, with a link of 15 minutes', async () => {
    const { service, attachments, signer } = setup();

    await expect(service.viewUrl('u1', 'd1', 'a1')).rejects.toThrow(
      NotFoundException,
    );
    attachments.find.mockResolvedValue({ ...stored, confirmed: true });

    expect(await service.viewUrl('u1', 'd1', 'a1')).toEqual({
      url: 'https://signed-read',
    });
    expect(signer.signRead).toHaveBeenCalledWith(
      'bucket-1',
      stored.storagePath,
      new Date(NOW.getTime() + 15 * 60 * 1000),
    );
  });
});
