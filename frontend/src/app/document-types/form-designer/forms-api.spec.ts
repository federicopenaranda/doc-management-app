import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../../api-url';
import { FormsApi } from './forms-api';
import type { FormDefinition } from './form.model';

const API = 'http://localhost:3000';
const definition: FormDefinition = { schemaVersion: 1, tabs: [], conditions: [] };

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_URL, useValue: API },
    ],
  });
  return { api: TestBed.inject(FormsApi), http: TestBed.inject(HttpTestingController) };
}

describe('FormsApi', () => {
  it('reads the form state of a type', async () => {
    const { api, http } = setup();
    const result = api.get('t1');
    http
      .expectOne({ method: 'GET', url: `${API}/document-types/t1/form` })
      .flush({ draft: null, published: null, usedKeys: [] });
    expect(await result).toEqual({ draft: null, published: null, usedKeys: [] });
  });

  it('saves the draft with the time of the version it edits', async () => {
    const { api, http } = setup();
    const result = api.saveDraft('t1', definition, '2026-11-30T12:00:00.123Z');
    const req = http.expectOne({ method: 'PUT', url: `${API}/document-types/t1/form/draft` });
    expect(req.request.body).toEqual({ definition, baseUpdatedAt: '2026-11-30T12:00:00.123Z' });
    req.flush({ id: 'r1' });
    expect(await result).toEqual({ id: 'r1' });
  });

  it('publishes the draft', async () => {
    const { api, http } = setup();
    const result = api.publish('t1');
    http
      .expectOne({ method: 'POST', url: `${API}/document-types/t1/form/publish` })
      .flush({ version: 1 });
    expect(await result).toEqual({ version: 1 });
  });
});
