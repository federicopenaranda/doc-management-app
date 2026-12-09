import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { UsersRepository } from '../../auth/users.repository.js';
import type { DocumentTypesRepository } from '../document-types.repository.js';
import type { CustomListsRepository } from '../../custom-lists/custom-lists.repository.js';
import type { FormDefinition, Form, FormField } from './form.model.js';
import type { FormsRepository } from './forms.repository.js';
import { FormsService } from './forms.service.js';

const text = (id: string, key: string, label = 'Invoice number') => ({
  id,
  key,
  type: 'text' as const,
  label,
  helpText: null,
  required: true,
  default: null,
  applyToCreated: false,
  settings: { minLength: null, maxLength: 255 },
});
const LIST_ID = '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d';
const listField = (): FormField => ({
  id: 'f_list',
  key: 'supplier',
  type: 'list',
  label: 'Supplier',
  helpText: null,
  required: false,
  default: null,
  applyToCreated: false,
  settings: { listId: LIST_ID },
});
const def = (...fields: FormField[]): FormDefinition => ({
  schemaVersion: 1,
  tabs: [{ id: 't_1', label: 'General', fields }],
  conditions: [],
});
const at = (iso: string) => new Date(iso);
const formOf = (over: Partial<Form>): Form => ({
  id: 'r1',
  version: null,
  status: 'draft',
  definition: def(text('f_1', 'invoice_number')),
  updatedAt: at('2026-11-30T12:00:00.123Z'),
  updatedByName: 'Ana',
  publishedAt: null,
  publishedByName: null,
  ...over,
});

function setup(
  state: {
    admin?: string | null;
    exists?: boolean;
    draft?: Form | null;
    published?: Form | null;
    history?: FormDefinition[];
    availableLists?: string[];
  } = {},
) {
  const users = {
    adminClientOf: vi
      .fn()
      .mockResolvedValue(state.admin === undefined ? 'c1' : state.admin),
  };
  const types = { exists: vi.fn().mockResolvedValue(state.exists ?? true) };
  const draft = state.draft === undefined ? null : state.draft;
  const forms = {
    draft: vi.fn().mockResolvedValue(draft),
    latestPublished: vi.fn().mockResolvedValue(state.published ?? null),
    publishedDefinitions: vi.fn().mockResolvedValue(state.history ?? []),
    versions: vi.fn().mockResolvedValue([]),
    insertDraft: vi.fn().mockResolvedValue(formOf({})),
    updateDraft: vi.fn().mockResolvedValue(formOf({})),
    publish: vi
      .fn()
      .mockResolvedValue(formOf({ status: 'published', version: 1 })),
  };
  const customLists = {
    activeListIds: vi.fn().mockResolvedValue(state.availableLists ?? []),
  };
  const service = new FormsService(
    users as unknown as UsersRepository,
    types as unknown as DocumentTypesRepository,
    forms as unknown as FormsRepository,
    customLists as unknown as CustomListsRepository,
  );
  return { service, forms, types, customLists };
}

const errorCodes = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    const body = (error as ConflictException).getResponse() as {
      errors: { errorCode: string }[];
    };
    return body.errors.map((e) => e.errorCode);
  }
  throw new Error('expected a rejection');
};

describe('FormsService access', () => {
  it('refuses a user who is not an admin of an active client (403)', async () => {
    const { service, forms } = setup({ admin: null });

    await expect(service.get('u1', 't1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(forms.draft).not.toHaveBeenCalled();
  });

  it('answers 404 for a type of another client or an archived one', async () => {
    const { service, types } = setup({ exists: false });

    await expect(
      service.saveDraft('u1', 't9', {}, null),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(types.exists).toHaveBeenCalledWith('c1', 't9');
  });
});

describe('FormsService.get', () => {
  it('returns the draft, the latest published version and every key used so far', async () => {
    const published = formOf({ status: 'published', version: 2 });
    const { service } = setup({
      draft: formOf({}),
      published,
      history: [def(text('f_9', 'paid'))],
    });

    expect(await service.get('u1', 't1')).toEqual({
      draft: formOf({}),
      published,
      usedKeys: ['paid'],
    });
  });
});

describe('FormsService.saveDraft', () => {
  const body = def(text('f_1', 'invoice_number', 'Invoice no.'));

  it('rejects a definition with a bad structure (400)', async () => {
    const { service } = setup();

    await expect(
      service.saveDraft('u1', 't1', { schemaVersion: 2 }, null),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates the first draft when the type has no form yet', async () => {
    const { service, forms } = setup();

    await service.saveDraft('u1', 't1', body, null);

    expect(forms.insertDraft).toHaveBeenCalledWith('t1', body, 'u1');
  });

  it('creates a draft from the published version the page started from', async () => {
    const published = formOf({
      status: 'published',
      version: 1,
      updatedAt: at('2026-11-29T10:00:00.000Z'),
    });
    const { service, forms } = setup({ published });

    await service.saveDraft('u1', 't1', body, '2026-11-29T10:00:00.000Z');

    expect(forms.insertDraft).toHaveBeenCalled();
  });

  it('overwrites the draft the page saw', async () => {
    const { service, forms } = setup({ draft: formOf({}) });

    await service.saveDraft('u1', 't1', body, '2026-11-30T12:00:00.123Z');

    expect(forms.updateDraft).toHaveBeenCalledWith(
      't1',
      body,
      at('2026-11-30T12:00:00.123Z'),
      'u1',
    );
  });

  it('answers 409 changed-elsewhere when the page is behind the draft, and saves nothing', async () => {
    const { service, forms } = setup({ draft: formOf({}) });

    expect(
      await errorCodes(
        service.saveDraft('u1', 't1', body, '2026-11-30T11:00:00.000Z'),
      ),
    ).toEqual(['changed-elsewhere']);
    expect(forms.updateDraft).not.toHaveBeenCalled();
  });

  it('answers 409 changed-elsewhere when someone published after the page loaded, instead of making a draft from an old copy', async () => {
    const published = formOf({
      status: 'published',
      version: 2,
      updatedAt: at('2026-11-30T13:00:00.000Z'),
    });
    const { service, forms } = setup({ published });

    expect(
      await errorCodes(
        service.saveDraft('u1', 't1', body, '2026-11-30T12:00:00.123Z'),
      ),
    ).toEqual(['changed-elsewhere']);
    expect(await errorCodes(service.saveDraft('u1', 't1', body, null))).toEqual(
      ['changed-elsewhere'],
    );
    expect(forms.insertDraft).not.toHaveBeenCalled();
  });

  it('answers 409 changed-elsewhere when the database refuses the write (a race)', async () => {
    const { service, forms } = setup();
    forms.insertDraft.mockResolvedValue(null);

    expect(await errorCodes(service.saveDraft('u1', 't1', body, null))).toEqual(
      ['changed-elsewhere'],
    );
  });

  it('refuses a changed or reused published key (409 with the problems)', async () => {
    const { service, forms } = setup({
      draft: formOf({}),
      history: [def(text('f_1', 'invoice_number'))],
    });

    const changed = def(text('f_1', 'invoice_no'));
    expect(
      await errorCodes(
        service.saveDraft('u1', 't1', changed, '2026-11-30T12:00:00.123Z'),
      ),
    ).toEqual(['key-changed']);
    expect(forms.updateDraft).not.toHaveBeenCalled();
  });

  it('saves a draft that cannot be published yet', async () => {
    const { service, forms } = setup();

    await service.saveDraft(
      'u1',
      't1',
      def(text('f_1', 'invoice_number', '')),
      null,
    );

    expect(forms.insertDraft).toHaveBeenCalled();
  });
});

describe('FormsService.publish', () => {
  it('answers 404 when there is no draft', async () => {
    const { service } = setup();

    await expect(service.publish('u1', 't1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('answers 409 with the problems when the draft is not publishable', async () => {
    const draft = formOf({
      definition: def(text('f_1', 'invoice_number', '')),
    });
    const { service, forms } = setup({ draft });

    expect(await errorCodes(service.publish('u1', 't1'))).toEqual([
      'label-empty',
    ]);
    expect(forms.publish).not.toHaveBeenCalled();
  });

  it('publishes the draft it checked', async () => {
    const draft = formOf({});
    const { service, forms } = setup({ draft });

    expect((await service.publish('u1', 't1')).version).toBe(1);
    expect(forms.publish).toHaveBeenCalledWith('t1', draft.updatedAt, 'u1');
  });

  it('answers 409 changed-elsewhere when the draft changed during the check', async () => {
    const { service, forms } = setup({ draft: formOf({}) });
    forms.publish.mockResolvedValue(null);

    expect(await errorCodes(service.publish('u1', 't1'))).toEqual([
      'changed-elsewhere',
    ]);
  });
});

describe('FormsService and custom lists', () => {
  const withList = () =>
    formOf({ definition: def(text('f_1', 'invoice_number'), listField()) });

  it('saves a draft whose list is gone: only Publish checks lists', async () => {
    const { service, forms, customLists } = setup({ draft: null });

    await service.saveDraft('u1', 't1', withList().definition, null);

    expect(forms.insertDraft).toHaveBeenCalled();
    expect(customLists.activeListIds).not.toHaveBeenCalled();
  });

  it("refuses to publish a field whose list is archived or not the client's (409 list-unavailable)", async () => {
    const { service, forms, customLists } = setup({
      draft: withList(),
      availableLists: [],
    });

    expect(await errorCodes(service.publish('u1', 't1'))).toEqual([
      'list-unavailable',
    ]);
    expect(customLists.activeListIds).toHaveBeenCalledWith('c1', [LIST_ID]);
    expect(forms.publish).not.toHaveBeenCalled();
  });

  it('publishes when the list is available', async () => {
    const { service } = setup({
      draft: withList(),
      availableLists: [LIST_ID],
    });

    expect((await service.publish('u1', 't1')).version).toBe(1);
  });
});
