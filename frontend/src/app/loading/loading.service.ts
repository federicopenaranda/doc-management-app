import { Service, signal } from '@angular/core';

/** An operation shorter than this never shows the bar (no flicker for quick requests). */
const SHOW_AFTER_MS = 200;

/** Counts the operations in progress; `visible` is true once something has been running for 200 ms. */
@Service()
export class LoadingService {
  readonly visible = signal(false);
  private running = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  start(): void {
    this.running += 1;
    if (this.running === 1) {
      this.timer = setTimeout(() => this.visible.set(true), SHOW_AFTER_MS);
    }
  }

  end(): void {
    if (this.running === 0) return;
    this.running -= 1;
    if (this.running > 0) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.visible.set(false);
  }
}
