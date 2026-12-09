import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../api-url';
import { CustomListsApi } from './custom-lists-api';
import type { CustomList, CustomListItem } from './custom-list.model';

const API = 'http://localhost:3000';
const suppliers: CustomList = {
  id: 'l1',
  name: 'Suppliers',
  itemCount: 2,
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
  createdByName: 'Ana García',
  updatedByName: 'Ana García',
};
const acme: CustomListItem = {
  id: 'i1',
  name: 'Acme',
  code: 'A-1',
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_URL, useValue: API },
    ],
  });
  return { api: TestBed.inject(CustomListsApi), http: TestBed.inject(HttpTestingController) };
}

describe('CustomListsApi', () => {
  it('lists the custom lists', async () => {
    const { api, http } = setup();
    const result = api.list();
    http.expectOne({ method: 'GET', url: `${API}/custom-lists` }).flush([suppliers]);
    expect(await result).toEqual([suppliers]);
  });

  it('gets one list from the list, rejecting with a 404 when it is not there', async () => {
    const { api, http } = setup();
    const found = api.get('l1');
    http.expectOne(`${API}/custom-lists`).flush([suppliers]);
    expect(await found).toEqual(suppliers);

    const missing = api.get('l9');
    http.expectOne(`${API}/custom-lists`).flush([suppliers]);
    await expect(missing).rejects.toMatchObject({ status: 404 });
  });

  it('creates and updates a list with its name', async () => {
    const { api, http } = setup();

    const created = api.create({ name: 'Suppliers' });
    const post = http.expectOne({ method: 'POST', url: `${API}/custom-lists` });
    expect(post.request.body).toEqual({ name: 'Suppliers' });
    post.flush(suppliers);
    expect(await created).toEqual(suppliers);

    const updated = api.update('l1', { name: 'Vendors' });
    const put = http.expectOne({ method: 'PUT', url: `${API}/custom-lists/l1` });
    expect(put.request.body).toEqual({ name: 'Vendors' });
    put.flush({ ...suppliers, name: 'Vendors' });
    expect((await updated).name).toBe('Vendors');
  });

  it('archives a list', async () => {
    const { api, http } = setup();
    const done = api.archive('l1');
    http.expectOne({ method: 'POST', url: `${API}/custom-lists/l1/archive` }).flush(null);
    await expect(done).resolves.toBeUndefined();
  });

  it('lists, creates, updates and archives the items of a list', async () => {
    const { api, http } = setup();

    const items = api.items('l1');
    http.expectOne({ method: 'GET', url: `${API}/custom-lists/l1/items` }).flush([acme]);
    expect(await items).toEqual([acme]);

    const created = api.createItem('l1', { name: 'Acme', code: 'A-1' });
    const post = http.expectOne({ method: 'POST', url: `${API}/custom-lists/l1/items` });
    expect(post.request.body).toEqual({ name: 'Acme', code: 'A-1' });
    post.flush(acme);
    await created;

    const updated = api.updateItem('l1', 'i1', { name: 'Acme Inc', code: null });
    const put = http.expectOne({ method: 'PUT', url: `${API}/custom-lists/l1/items/i1` });
    expect(put.request.body).toEqual({ name: 'Acme Inc', code: null });
    put.flush(acme);
    await updated;

    const archived = api.archiveItem('l1', 'i1');
    http.expectOne({ method: 'POST', url: `${API}/custom-lists/l1/items/i1/archive` }).flush(null);
    await expect(archived).resolves.toBeUndefined();
  });
});
