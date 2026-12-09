import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { loadingInterceptor } from './loading.interceptor';
import { LoadingService } from './loading.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([loadingInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const loading = TestBed.inject(LoadingService);
  return {
    client: TestBed.inject(HttpClient),
    http: TestBed.inject(HttpTestingController),
    start: vi.spyOn(loading, 'start'),
    end: vi.spyOn(loading, 'end'),
  };
}

describe('loadingInterceptor', () => {
  it('marks a request as running until it is answered', () => {
    const { client, http, start, end } = setup();

    client.get('/x').subscribe();
    expect(start).toHaveBeenCalledTimes(1);
    expect(end).not.toHaveBeenCalled();
    http.expectOne('/x').flush({});

    expect(end).toHaveBeenCalledTimes(1);
  });

  it('marks it as over when the request fails', () => {
    const { client, http, end } = setup();

    client.get('/x').subscribe({ error: () => undefined });
    http.expectOne('/x').flush('no', { status: 500, statusText: 'Server Error' });

    expect(end).toHaveBeenCalledTimes(1);
  });

  it('marks it as over when the caller gives up', () => {
    const { client, end } = setup();

    client.get('/x').subscribe().unsubscribe();

    expect(end).toHaveBeenCalledTimes(1);
  });
});
