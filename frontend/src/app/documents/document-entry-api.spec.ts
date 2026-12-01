import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../api-url';
import { DocumentEntryApi } from './document-entry-api';
import type { NewDocumentBody } from './document.model';

const API = 'http://localhost:3000';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_URL, useValue: API },
    ],
  });
  return { api: TestBed.inject(DocumentEntryApi), http: TestBed.inject(HttpTestingController) };
}

describe('DocumentEntryApi', () => {
  it('gets the form of a type with GET /documents/new/:typeId', async () => {
    const { api, http } = setup();
    const form = { type: { id: 't1', name: 'Invoice' }, form: { id: 'f1', version: 1 } };

    const result = api.newForm('t1');
    http.expectOne(`${API}/documents/new/t1`).flush(form);

    expect(await result).toEqual(form);
  });

  it('saves a document with POST /documents', async () => {
    const { api, http } = setup();
    const body: NewDocumentBody = { typeId: 't1', formId: 'f1', values: { a: 1 }, file: null };

    const result = api.create(body);
    const req = http.expectOne(`${API}/documents`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ id: 'd1', upload: null });

    expect(await result).toEqual({ id: 'd1', upload: null });
  });
});
