import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.model.js';
import { DocumentEntryController } from './document-entry.controller.js';
import type { DocumentEntryService } from './document-entry.service.js';

const request = { user: { id: 'u1' } } as AuthenticatedRequest;
const TYPE = '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const FORM = '7a2e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const DOC = '8b3f0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const body = {
  typeId: TYPE,
  formId: FORM,
  values: { number: 'A-1' },
  file: {
    name: 'a.pdf',
    contentType: 'application/pdf',
    sha256: 'f'.repeat(64),
  },
};

function setup() {
  const newForm = vi.fn().mockResolvedValue({ type: { id: TYPE } });
  const create = vi.fn().mockResolvedValue({ id: 'd1', upload: null });
  const editForm = vi.fn().mockResolvedValue({ document: { id: DOC } });
  const update = vi.fn().mockResolvedValue(undefined);
  return {
    newForm,
    create,
    editForm,
    update,
    controller: new DocumentEntryController({
      newForm,
      create,
      editForm,
      update,
    } as unknown as DocumentEntryService),
  };
}

describe('DocumentEntryController', () => {
  it('answers the form for a new document of a type', async () => {
    const { controller, newForm } = setup();

    expect(await controller.newForm(request, TYPE)).toEqual({
      type: { id: TYPE },
    });
    expect(newForm).toHaveBeenCalledWith('u1', TYPE);
  });

  it('answers 404 for a type id that is not an id', () => {
    const { controller, newForm } = setup();

    expect(() => controller.newForm(request, 'x')).toThrow(NotFoundException);
    expect(newForm).not.toHaveBeenCalled();
  });

  it('creates a document from a valid body', async () => {
    const { controller, create } = setup();

    expect(await controller.create(request, body)).toEqual({
      id: 'd1',
      upload: null,
    });
    expect(create).toHaveBeenCalledWith('u1', body);
  });

  it.each([
    ['an extra property', { ...body, extra: 1 }],
    [
      'a file name with a slash',
      { ...body, file: { ...body.file, name: 'a/b.pdf' } },
    ],
    [
      'a sha256 that is not 64 hex',
      { ...body, file: { ...body.file, sha256: 'xyz' } },
    ],
    ['a type id that is not a uuid', { ...body, typeId: 't1' }],
    ['no file key', { typeId: TYPE, formId: FORM, values: {} }],
  ])('refuses %s with 400, creating nothing', (_, bad) => {
    const { controller, create } = setup();

    expect(() => controller.create(request, bad)).toThrow(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('answers the edit form of a document', async () => {
    const { controller, editForm } = setup();

    expect(await controller.editForm(request, DOC)).toEqual({
      document: { id: DOC },
    });
    expect(editForm).toHaveBeenCalledWith('u1', DOC);
  });

  it('answers 404 for a document id that is not an id', () => {
    const { controller, editForm } = setup();

    expect(() => controller.editForm(request, 'x')).toThrow(NotFoundException);
    expect(() => controller.update(request, 'x', { values: {} })).toThrow(
      NotFoundException,
    );
    expect(editForm).not.toHaveBeenCalled();
  });

  it('saves the values of a document', async () => {
    const { controller, update } = setup();

    await controller.update(request, DOC, { values: { number: 'B' } });

    expect(update).toHaveBeenCalledWith('u1', DOC, { number: 'B' });
  });

  it('refuses a body that is not only values (no file, no extra keys)', () => {
    const { controller, update } = setup();

    expect(() =>
      controller.update(request, DOC, { values: {}, file: body.file }),
    ).toThrow(BadRequestException);
    expect(() => controller.update(request, DOC, {})).toThrow(
      BadRequestException,
    );
    expect(update).not.toHaveBeenCalled();
  });
});
