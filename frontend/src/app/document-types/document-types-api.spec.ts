import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../api-url';
import { DocumentTypesApi } from './document-types-api';
import type { DocumentType } from './document-type.model';

const API = 'http://localhost:3000';
const invoice: DocumentType = {
  id: 't1',
  name: 'Invoice',
  documentType: 'record',
  enabled: true,
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  createdByName: 'Ana García',
  updatedByName: 'Ana García',
  hasPublishedForm: false,
};
const input = { name: 'Invoice', documentType: 'record' as const };

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_URL, useValue: API },
    ],
  });
  return { api: TestBed.inject(DocumentTypesApi), http: TestBed.inject(HttpTestingController) };
}

describe('DocumentTypesApi', () => {
  it('lists the document types', async () => {
    const { api, http } = setup();
    const result = api.list();
    http.expectOne({ method: 'GET', url: `${API}/document-types` }).flush([invoice]);
    expect(await result).toEqual([invoice]);
  });

  it('gets one type from the list, rejecting with a 404 when it is not there', async () => {
    const { api, http } = setup();
    const found = api.get('t1');
    http.expectOne(`${API}/document-types`).flush([invoice]);
    expect(await found).toEqual(invoice);

    const missing = api.get('t9');
    http.expectOne(`${API}/document-types`).flush([invoice]);
    await expect(missing).rejects.toMatchObject({ status: 404 });
  });

  it('creates and updates a type', async () => {
    const { api, http } = setup();
    const created = api.create(input);
    const post = http.expectOne({ method: 'POST', url: `${API}/document-types` });
    expect(post.request.body).toEqual(input);
    post.flush(invoice);
    expect(await created).toEqual(invoice);

    const updated = api.update('t1', input);
    const put = http.expectOne({ method: 'PUT', url: `${API}/document-types/t1` });
    expect(put.request.body).toEqual(input);
    put.flush(invoice);
    expect(await updated).toEqual(invoice);
  });

  it('enables, disables and archives a type', async () => {
    const { api, http } = setup();
    const disabled = api.setEnabled('t1', false);
    http
      .expectOne({ method: 'POST', url: `${API}/document-types/t1/disable` })
      .flush({ ...invoice, enabled: false });
    expect((await disabled).enabled).toBe(false);

    const enabled = api.setEnabled('t1', true);
    http.expectOne({ method: 'POST', url: `${API}/document-types/t1/enable` }).flush(invoice);
    await enabled;

    const archived = api.archive('t1');
    http.expectOne({ method: 'POST', url: `${API}/document-types/t1/archive` }).flush(null);
    await archived;
  });
});
