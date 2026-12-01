import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { TestBed } from '@angular/core/testing';
import { DocumentTypesApi } from './document-types-api';
import type { DocumentType } from './document-type.model';
import { DocumentTypeFormPage } from './document-type-form-page';

const invoice: DocumentType = {
  id: 't1',
  name: 'Invoice',
  documentType: 'record_set',
  enabled: true,
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  createdByName: 'Ana García',
  updatedByName: 'Ana García',
  hasPublishedForm: false,
};

async function setup(
  id: string | null,
  api: Partial<Record<keyof DocumentTypesApi, unknown>> = {},
) {
  const fake = {
    get: vi.fn(async () => invoice),
    create: vi.fn(async () => invoice),
    update: vi.fn(async () => invoice),
    ...api,
  };
  await render(DocumentTypeFormPage, {
    providers: [
      provideRouter([]),
      { provide: DocumentTypesApi, useValue: fake },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return { api: fake, navigate };
}

const nameInput = () => screen.getByRole('textbox', { name: /name/i }) as HTMLInputElement;
const submit = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('DocumentTypeFormPage', () => {
  it('creates a type with the trimmed name and the default kind Record, then goes back to the list', async () => {
    const { api, navigate } = await setup(null);

    expect(screen.getByRole('heading', { name: 'Add document type' })).toBeTruthy();
    await fireEvent.input(nameInput(), { target: { value: '  Invoice ' } });
    await fireEvent.click(submit(/create document type/i));

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith({ name: 'Invoice', documentType: 'record' }),
    );
    expect(navigate).toHaveBeenCalledWith('/document-types');
  });

  it('does not submit an empty or blank name', async () => {
    const { api } = await setup(null);

    await fireEvent.input(nameInput(), { target: { value: '   ' } });

    expect(submit(/create document type/i).disabled).toBe(true);
    expect(api.create).not.toHaveBeenCalled();
  });

  it('offers the two kinds with their English labels', async () => {
    await setup(null);

    await fireEvent.click(screen.getByRole('combobox', { name: /type/i }));

    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent?.trim())).toEqual(['Record Set', 'Record']);
  });

  it('edits: fills the form from the type and saves with update', async () => {
    const { api, navigate } = await setup('t1');

    expect(await screen.findByRole('heading', { name: 'Edit document type' })).toBeTruthy();
    await waitFor(() => expect(nameInput().value).toBe('Invoice'));
    await fireEvent.input(nameInput(), { target: { value: 'Invoices' } });
    await fireEvent.click(submit(/save changes/i));

    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('t1', {
        name: 'Invoices',
        documentType: 'record_set',
      }),
    );
    expect(navigate).toHaveBeenCalledWith('/document-types');
  });

  it('says when the name is already used by another type', async () => {
    await setup(null, {
      create: vi.fn(async () => {
        throw new HttpErrorResponse({ status: 409 });
      }),
    });

    await fireEvent.input(nameInput(), { target: { value: 'Invoice' } });
    await fireEvent.click(submit(/create document type/i));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'A document type with this name already exists',
    );
  });

  it('says when the type to edit does not exist', async () => {
    await setup('t9', {
      get: vi.fn(async () => {
        throw new HttpErrorResponse({ status: 404 });
      }),
    });

    expect((await screen.findByRole('alert')).textContent).toContain('Document type not found');
  });
});
