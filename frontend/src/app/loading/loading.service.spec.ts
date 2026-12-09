import { TestBed } from '@angular/core/testing';
import { LoadingService } from './loading.service';

function setup() {
  vi.useFakeTimers();
  return TestBed.inject(LoadingService);
}

describe('LoadingService', () => {
  afterEach(() => vi.useRealTimers());

  it('shows nothing when nothing is running', () => {
    expect(setup().visible()).toBe(false);
  });

  it('shows the bar only after the operation has taken 200 ms', () => {
    const loading = setup();

    loading.start();
    vi.advanceTimersByTime(199);
    expect(loading.visible()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(loading.visible()).toBe(true);
  });

  it('never shows the bar for an operation that ends before 200 ms', () => {
    const loading = setup();

    loading.start();
    vi.advanceTimersByTime(100);
    loading.end();
    vi.advanceTimersByTime(500);

    expect(loading.visible()).toBe(false);
  });

  it('hides the bar when the last of several operations ends, not before', () => {
    const loading = setup();

    loading.start();
    loading.start();
    vi.advanceTimersByTime(200);
    loading.end();
    expect(loading.visible()).toBe(true);
    loading.end();
    expect(loading.visible()).toBe(false);
  });

  it('starts the delay again for an operation that begins after the bar was hidden', () => {
    const loading = setup();
    loading.start();
    vi.advanceTimersByTime(200);
    loading.end();

    loading.start();
    expect(loading.visible()).toBe(false);
    vi.advanceTimersByTime(200);
    expect(loading.visible()).toBe(true);
  });

  it('ignores an end with nothing running', () => {
    const loading = setup();

    loading.end();
    loading.start();
    vi.advanceTimersByTime(200);

    expect(loading.visible()).toBe(true);
  });
});
