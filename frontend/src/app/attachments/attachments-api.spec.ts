import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../api-url';
import { AttachmentsApi } from './attachments-api';

const API = 'http://localhost:3000';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_URL, useValue: API },
    ],
  });
  return { api: TestBed.inject(AttachmentsApi), http: TestBed.inject(HttpTestingController) };
}

describe('AttachmentsApi', () => {
  it('announces a file with POST /documents/:id/attachments', async () => {
    const { api, http } = setup();
    const input = { fieldKey: 'contract', name: 'c.pdf', contentType: 'application/pdf', size: 10 };

    const result = api.announce('d1', input);
    const req = http.expectOne(`${API}/documents/d1/attachments`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(input);
    req.flush({ id: 'a1', upload: { url: 'https://put', headers: {} } });

    expect((await result).id).toBe('a1');
  });

  it('confirms with POST .../:attId/confirm', async () => {
    const { api, http } = setup();

    const result = api.confirm('d1', 'a1');
    const req = http.expectOne(`${API}/documents/d1/attachments/a1/confirm`);
    expect(req.request.method).toBe('POST');
    req.flush(null);

    await expect(result).resolves.toBeUndefined();
  });

  it('removes with DELETE .../:attId', async () => {
    const { api, http } = setup();

    const result = api.remove('d1', 'a1');
    const req = http.expectOne(`${API}/documents/d1/attachments/a1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    await expect(result).resolves.toBeUndefined();
  });

  it('gets the link that opens a file with GET .../:attId/view-url', async () => {
    const { api, http } = setup();

    const result = api.viewUrl('d1', 'a1');
    http.expectOne(`${API}/documents/d1/attachments/a1/view-url`).flush({ url: 'https://read' });

    expect(await result).toBe('https://read');
  });
});
