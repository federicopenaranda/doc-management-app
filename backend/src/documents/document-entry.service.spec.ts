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
import type { DocumentTypesRepository } from '../document-types/document-types.repository.js';
import type { FormsRepository } from '../document-types/forms/forms.repository.js';
import type { FormDefinition } from '../document-types/forms/form.model.js';
import type { CustomListsRepository } from '../custom-lists/custom-lists.repository.js';
import type { AttachmentsRepository } from './attachments.repository.js';
import type { UrlSigner } from '../uploads/upload.model.js';
import { DocumentEntryService } from './document-entry.service.js';
import {
  DuplicateFileError,
  type DocumentsRepository,
} from './documents.repository.js';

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
          required: true,
          default: null,
          applyToCreated: false,
          settings: { minLength: null, maxLength: 30 },
        },
        {
          id: 'f_2',
          key: 'note',
          type: 'text',
          label: 'Note',
          helpText: null,
          required: false,
          default: null,
          applyToCreated: false,
          settings: { minLength: null, maxLength: 255 },
        },
      ],
    },
  ],
  conditions: [],
};
const published = { id: 'form2', version: 2, definition };
const listFieldOf = (required: boolean) => ({
  id: 'f_4',
  key: 'supplier',
  type: 'list' as const,
  label: 'Supplier',
  helpText: null,
  required,
  default: null,
  applyToCreated: false,
  settings: { listId: LIST_ID },
});
const withListField = (required = false) => ({
  ...published,
  definition: {
    ...definition,
    tabs: [
      {
        ...definition.tabs[0]!,
        fields: [...definition.tabs[0]!.fields, listFieldOf(required)],
      },
    ],
  },
});
const withUserField = {
  ...published,
  definition: {
    ...definition,
    tabs: [
      {
        ...definition.tabs[0]!,
        fields: [
          ...definition.tabs[0]!.fields,
          {
            id: 'f_3',
            key: 'reviewer',
            type: 'user' as const,
            label: 'Reviewer',
            helpText: null,
            required: false,
            default: null,
            applyToCreated: false,
            settings: {},
          },
        ],
      },
    ],
  },
};
const NOW = new Date('2026-12-01T10:00:00Z');
const U1 = '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d';
const U2 = '9a7c1d2e-8b3f-4c5a-a1b2-0d9e8f7a6b5c';
const LIST_ID = '5c1e7a90-2b4d-4e6f-8a3c-1d9b0e7f2a64';
const OTHER_LIST_ID = '7d2f8b01-3c5e-4f70-9b4d-2e0c1f8a3b75';
const ITEM_1 = 'a1111111-1111-4111-8111-111111111111';
const ITEM_2 = 'b2222222-2222-4222-8222-222222222222';
const SHA = 'c'.repeat(64);

function setup() {
  const users = {
    documentsAccessOf: vi
      .fn()
      .mockResolvedValue({ clientId: 'c1', storageFolder: 'acme' }),
    assignableOfClient: vi
      .fn()
      .mockResolvedValue([{ id: U1, name: 'Ana Pérez' }]),
  };
  const customLists = {
    activeChoices: vi.fn().mockResolvedValue({
      [LIST_ID]: [{ id: ITEM_1, name: 'Acme', code: 'A-1' }],
      [OTHER_LIST_ID]: [{ id: ITEM_2, name: 'Beta', code: null }],
    }),
  };
  const types = {
    forEntry: vi
      .fn()
      .mockResolvedValue({ id: 't1', name: 'Invoice', enabled: true }),
  };
  const forms = { latestPublished: vi.fn().mockResolvedValue(published) };
  const documents = {
    create: vi.fn().mockResolvedValue(undefined),
    bySha256: vi.fn().mockResolvedValue(null),
    releaseStaleSha256: vi.fn().mockResolvedValue(undefined),
  };
  const attachments = { activeOf: vi.fn().mockResolvedValue([]) };
  const sign = vi.fn().mockResolvedValue('https://signed');
  const service = new DocumentEntryService(
    users as unknown as UsersRepository,
    types as unknown as DocumentTypesRepository,
    forms as unknown as FormsRepository,
    documents as unknown as DocumentsRepository,
    { sign } as unknown as UrlSigner,
    { get: () => 'bucket-1' } as unknown as ConfigService<Env, true>,
    () => NOW,
    customLists as unknown as CustomListsRepository,
    attachments as unknown as AttachmentsRepository,
  );
  return {
    service,
    users,
    types,
    forms,
    documents,
    sign,
    customLists,
    attachments,
  };
}

const body = (over: object = {}) => ({
  typeId: 't1',
  formId: 'form2',
  values: { number: 'A-1', note: '' },
  file: null,
  ...over,
});

const errorsOf = async (promise: Promise<unknown>) => {
  const error = (await promise.catch((e: unknown) => e)) as HttpException;
  return (error.getResponse() as { errors: unknown[] }).errors;
};

describe('DocumentEntryService.newForm', () => {
  it('returns the type and its latest published version', async () => {
    const { service, types, users, customLists } = setup();

    expect(await service.newForm('u1', 't1')).toEqual({
      type: { id: 't1', name: 'Invoice' },
      form: { id: 'form2', version: 2, definition },
      users: [],
      lists: {},
    });
    expect(users.assignableOfClient).not.toHaveBeenCalled();
    expect(customLists.activeChoices).not.toHaveBeenCalled();
    expect(types.forEntry).toHaveBeenCalledWith('c1', 't1');
  });

  it('lists the enabled users of the client when the form has a user field', async () => {
    const { service, forms, users } = setup();
    forms.latestPublished.mockResolvedValue(withUserField);

    const result = await service.newForm('u1', 't1');

    expect(result.users).toEqual([{ id: U1, name: 'Ana Pérez' }]);
    expect(users.assignableOfClient).toHaveBeenCalledWith('c1');
  });

  it('returns the active items of the lists the form uses', async () => {
    const { service, forms, customLists } = setup();
    forms.latestPublished.mockResolvedValue(withListField());
    customLists.activeChoices.mockResolvedValue({
      [LIST_ID]: [{ id: ITEM_1, name: 'Acme', code: 'A-1' }],
    });

    const result = await service.newForm('u1', 't1');

    expect(result.lists).toEqual({
      [LIST_ID]: [{ id: ITEM_1, name: 'Acme', code: 'A-1' }],
    });
    expect(customLists.activeChoices).toHaveBeenCalledWith('c1', [LIST_ID]);
  });

  it('refuses a viewer (403)', async () => {
    const { service, users } = setup();
    users.documentsAccessOf.mockResolvedValue(null);

    await expect(service.newForm('u1', 't1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it.each([
    ['not in the client or archived', null, published],
    ['disabled', { id: 't1', name: 'Invoice', enabled: false }, published],
    [
      'without a published form',
      { id: 't1', name: 'Invoice', enabled: true },
      null,
    ],
  ])('answers 404 for a type %s', async (_, type, form) => {
    const { service, types, forms } = setup();
    types.forEntry.mockResolvedValue(type);
    forms.latestPublished.mockResolvedValue(form);

    await expect(service.newForm('u1', 't1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.create('u1', body())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('DocumentEntryService.create with a list field', () => {
  const values = (supplier: string) => ({ number: 'A-1', supplier });

  it("saves an item of the field's list", async () => {
    const { service, forms, documents, customLists } = setup();
    forms.latestPublished.mockResolvedValue(withListField());

    await service.create('u1', body({ values: values(ITEM_1) }));

    expect(customLists.activeChoices).toHaveBeenCalledWith('c1', [LIST_ID]);
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({ values: { number: 'A-1', supplier: ITEM_1 } }),
    );
  });

  it.each([
    ['an item of another list', ITEM_2],
    ['an archived or unknown item', 'c3333333-3333-4333-8333-333333333333'],
    ['something that is not an id', 'acme'],
  ])('refuses %s as invalid and saves nothing', async (_name, value) => {
    const { service, forms, documents } = setup();
    forms.latestPublished.mockResolvedValue(withListField());

    expect(
      await errorsOf(service.create('u1', body({ values: values(value) }))),
    ).toEqual([
      expect.objectContaining({ errorCode: 'invalid', field: 'supplier' }),
    ]);
    expect(documents.create).not.toHaveBeenCalled();
  });

  it('accepts no value for an optional list field without asking for items', async () => {
    const { service, forms, documents, customLists } = setup();
    forms.latestPublished.mockResolvedValue(withListField());

    await service.create('u1', body());

    expect(documents.create).toHaveBeenCalled();
    expect(customLists.activeChoices).not.toHaveBeenCalled();
  });

  it('asks for a value when the list field is required', async () => {
    const { service, forms } = setup();
    forms.latestPublished.mockResolvedValue(withListField(true));

    expect(await errorsOf(service.create('u1', body()))).toEqual([
      expect.objectContaining({ errorCode: 'required', field: 'supplier' }),
    ]);
  });
});

describe('DocumentEntryService.create', () => {
  it('accepts a user of the client and refuses any other user as invalid', async () => {
    const { service, forms, documents } = setup();
    forms.latestPublished.mockResolvedValue(withUserField);

    await service.create(
      'u1',
      body({ values: { number: 'A-1', reviewer: U1 } }),
    );
    expect(documents.create).toHaveBeenCalledTimes(1);

    expect(
      await errorsOf(
        service.create('u1', body({ values: { number: 'A-1', reviewer: U2 } })),
      ),
    ).toEqual([
      expect.objectContaining({ errorCode: 'invalid', field: 'reviewer' }),
    ]);
    expect(documents.create).toHaveBeenCalledTimes(1);
  });

  it('saves a document without a file: cleaned values, no path, no upload', async () => {
    const { service, documents } = setup();

    const result = await service.create('u1', body());

    expect(result.upload).toBeNull();
    expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(documents.create).toHaveBeenCalledWith({
      id: result.id,
      clientId: 'c1',
      typeId: 't1',
      formId: 'form2',
      values: { number: 'A-1' },
      createdBy: 'u1',
      storagePath: null,
      originalName: null,
      sha256: null,
    });
  });

  it('with a file, stores its path and hash and signs one PUT into the document folder for 15 minutes', async () => {
    const { service, documents, sign } = setup();

    const result = await service.create(
      'u1',
      body({
        file: {
          name: 'Factura.pdf',
          contentType: 'application/pdf',
          sha256: SHA,
        },
      }),
    );

    const path = `originals/acme/factura-${result.id.replace(/-/g, '').slice(0, 8)}/Factura.pdf`;
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        storagePath: path,
        originalName: 'Factura.pdf',
        sha256: SHA,
      }),
    );
    expect(sign).toHaveBeenCalledWith(
      'bucket-1',
      path,
      'application/pdf',
      new Date(NOW.getTime() + 15 * 60 * 1000),
      { 'x-goog-meta-uploaded-by': 'u1' },
    );
    expect(result.upload).toEqual({
      url: 'https://signed',
      headers: {
        'Content-Type': 'application/pdf',
        'x-goog-if-generation-match': '0',
        'x-goog-meta-uploaded-by': 'u1',
      },
    });
  });

  it('answers 409 form-changed when a newer version was published', async () => {
    const { service, documents } = setup();

    const promise = service.create('u1', body({ formId: 'form1' }));

    await expect(promise).rejects.toBeInstanceOf(ConflictException);
    expect(
      await errorsOf(service.create('u1', body({ formId: 'form1' }))),
    ).toEqual([expect.objectContaining({ errorCode: 'form-changed' })]);
    expect(documents.create).not.toHaveBeenCalled();
  });

  it('answers 400 with one error per value problem, keyed by field', async () => {
    const { service, documents } = setup();
    const call = () =>
      service.create('u1', body({ values: { number: '', old: 1 } }));

    await expect(call()).rejects.toBeInstanceOf(BadRequestException);
    expect(await errorsOf(call())).toEqual([
      expect.objectContaining({ errorCode: 'required', field: 'number' }),
      expect.objectContaining({ errorCode: 'unknown-key', field: 'old' }),
    ]);
    expect(documents.create).not.toHaveBeenCalled();
  });

  it('answers 409 duplicate-file with the document already holding the file, saving and signing nothing', async () => {
    const { service, documents, sign } = setup();
    documents.bySha256.mockResolvedValue({
      id: 'd9',
      typeName: 'Invoice',
      createdAt: new Date('2026-11-20T09:00:00Z'),
    });
    const call = () =>
      service.create(
        'u1',
        body({
          file: { name: 'a.pdf', contentType: 'application/pdf', sha256: SHA },
        }),
      );

    await expect(call()).rejects.toBeInstanceOf(ConflictException);
    expect(await errorsOf(call())).toEqual([
      expect.objectContaining({
        errorCode: 'duplicate-file',
        field: 'file',
        details: {
          documentId: 'd9',
          typeName: 'Invoice',
          createdAt: '2026-11-20T09:00:00.000Z',
        },
      }),
    ]);
    expect(documents.bySha256).toHaveBeenCalledWith('c1', SHA);
    expect(documents.create).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it('first frees the hash of an earlier save whose file never arrived (its upload link has expired), so the file can be added again', async () => {
    const { service, documents } = setup();

    await service.create(
      'u1',
      body({
        file: { name: 'a.pdf', contentType: 'application/pdf', sha256: SHA },
      }),
    );

    expect(documents.releaseStaleSha256).toHaveBeenCalledWith('c1', SHA);
    expect(
      documents.releaseStaleSha256.mock.invocationCallOrder[0],
    ).toBeLessThan(documents.bySha256.mock.invocationCallOrder[0]!);
  });

  it('answers the same 409 when another save of the same file wins the race', async () => {
    const { service, documents, sign } = setup();
    documents.create.mockRejectedValue(new DuplicateFileError('dup'));
    documents.bySha256
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'd9', typeName: null, createdAt: NOW });

    const errors = await errorsOf(
      service.create(
        'u1',
        body({
          file: { name: 'a.pdf', contentType: 'application/pdf', sha256: SHA },
        }),
      ),
    );

    expect(errors).toEqual([
      expect.objectContaining({
        errorCode: 'duplicate-file',
        details: {
          documentId: 'd9',
          typeName: '',
          createdAt: NOW.toISOString(),
        },
      }),
    ]);
    expect(sign).not.toHaveBeenCalled();
  });
});

describe('DocumentEntryService editing', () => {
  const saved = (values: Record<string, unknown> = { number: 'A-1' }) => ({
    id: 'd1',
    typeId: 't1',
    typeName: 'Invoice',
    formId: 'form1',
    values,
  });
  const own = { id: 'form1', version: 1, definition };

  function editSetup(form = own, values?: Record<string, unknown>) {
    const base = setup();
    const forEdit = vi.fn().mockResolvedValue(saved(values));
    const updateValues = vi.fn().mockResolvedValue(true);
    const byId = vi.fn().mockResolvedValue(form);
    Object.assign(base.documents, { forEdit, updateValues });
    Object.assign(base.forms, { byId });
    return { ...base, forEdit, updateValues, byId };
  }

  it('answers the document with the form version it was created with, not the latest', async () => {
    const { service, forms, forEdit } = editSetup();

    expect(await service.editForm('u1', 'd1')).toEqual({
      document: {
        id: 'd1',
        typeName: 'Invoice',
        formVersion: 1,
        values: { number: 'A-1' },
      },
      definition,
      users: [],
      lists: {},
      attachments: [],
    });
    expect(forEdit).toHaveBeenCalledWith('d1', 'c1');
    expect(forms.latestPublished).not.toHaveBeenCalled();
  });

  it('lists the active attachments of the document, without the storage path', async () => {
    const { service, attachments } = editSetup();
    attachments.activeOf.mockResolvedValue([
      {
        id: 'a1',
        fieldKey: 'contract',
        name: 'c.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1000,
        confirmed: true,
        storagePath: 'attachments/x',
      },
    ]);

    const result = await service.editForm('u1', 'd1');

    expect(attachments.activeOf).toHaveBeenCalledWith('d1');
    expect(result.attachments).toEqual([
      {
        id: 'a1',
        fieldKey: 'contract',
        name: 'c.pdf',
        sizeBytes: 1000,
        confirmed: true,
      },
    ]);
  });

  it('offers users and list items for the fields of that version', async () => {
    const { service, customLists } = editSetup(
      { ...own, definition: withListField().definition },
      { number: 'A-1' },
    );

    const result = await service.editForm('u1', 'd1');

    expect(result.lists[LIST_ID]).toEqual([
      { id: ITEM_1, name: 'Acme', code: 'A-1' },
    ]);
    expect(customLists.activeChoices).toHaveBeenCalledWith('c1', [LIST_ID]);
  });

  it('is forbidden for a user who cannot add documents', async () => {
    const { service, users } = editSetup();
    users.documentsAccessOf.mockResolvedValue(null);

    await expect(service.editForm('u1', 'd1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.update('u1', 'd1', {})).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('is not found for a document of another client or without a type', async () => {
    const { service, forEdit, updateValues } = editSetup();
    forEdit.mockResolvedValue(null);

    await expect(service.editForm('u1', 'd1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.update('u1', 'd1', { number: 'x' })).rejects.toThrow(
      NotFoundException,
    );
    expect(updateValues).not.toHaveBeenCalled();
  });

  it('saves the cleaned values with the form version of the document and who edited', async () => {
    const { service, updateValues } = editSetup();

    await service.update('u1', 'd1', { number: 'B-2', note: '' });

    expect(updateValues).toHaveBeenCalledWith(
      'd1',
      'c1',
      { number: 'B-2' },
      'u1',
    );
  });

  it('refuses a cleared required field', async () => {
    const { service, updateValues } = editSetup();

    expect(await errorsOf(service.update('u1', 'd1', { number: '' }))).toEqual([
      expect.objectContaining({ errorCode: 'required', field: 'number' }),
    ]);
    expect(updateValues).not.toHaveBeenCalled();
  });

  it('refuses a key the form version does not have', async () => {
    const { service } = editSetup();

    expect(
      await errorsOf(service.update('u1', 'd1', { number: 'A', zzz: 1 })),
    ).toEqual([
      expect.objectContaining({ errorCode: 'unknown-key', field: 'zzz' }),
    ]);
  });

  it('saves a user that is no longer enabled when it did not change', async () => {
    const { service, updateValues } = editSetup(
      { ...own, definition: withUserField.definition },
      { number: 'A-1', reviewer: U2 },
    );

    await service.update('u1', 'd1', { number: 'B-2', reviewer: U2 });

    expect(updateValues).toHaveBeenCalled();
  });

  it('refuses changing a user field to someone who is not enabled', async () => {
    const { service, updateValues } = editSetup(
      { ...own, definition: withUserField.definition },
      { number: 'A-1', reviewer: U1 },
    );

    expect(
      await errorsOf(
        service.update('u1', 'd1', { number: 'A-1', reviewer: U2 }),
      ),
    ).toEqual([
      expect.objectContaining({ errorCode: 'invalid', field: 'reviewer' }),
    ]);
    expect(updateValues).not.toHaveBeenCalled();
  });

  it('saves a list item that was archived since when it did not change, and refuses choosing it', async () => {
    const archived = 'c3333333-3333-4333-8333-333333333333';
    const form = { ...own, definition: withListField().definition };
    const unchanged = editSetup(form, { number: 'A-1', supplier: archived });

    await unchanged.service.update('u1', 'd1', {
      number: 'B-2',
      supplier: archived,
    });
    expect(unchanged.updateValues).toHaveBeenCalled();

    const changed = editSetup(form, { number: 'A-1', supplier: ITEM_1 });
    expect(
      await errorsOf(
        changed.service.update('u1', 'd1', {
          number: 'A-1',
          supplier: archived,
        }),
      ),
    ).toEqual([
      expect.objectContaining({ errorCode: 'invalid', field: 'supplier' }),
    ]);
  });

  it('is not found when the document disappears between reading and saving', async () => {
    const { service, updateValues } = editSetup();
    updateValues.mockResolvedValue(false);

    await expect(service.update('u1', 'd1', { number: 'A' })).rejects.toThrow(
      NotFoundException,
    );
  });
});
