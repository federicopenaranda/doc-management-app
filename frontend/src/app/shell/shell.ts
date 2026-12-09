import { Component, inject, signal, viewChild } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterOutlet } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { LoadingService } from '../loading/loading.service';
import { isTypingTarget } from './is-typing-target';
import { SideMenu } from './side-menu';
import { Toolbar } from './toolbar';

@Component({
  imports: [MatProgressBar, RouterOutlet, SideMenu, Toolbar],
  selector: 'dms-shell',
  host: { '(document:keydown)': 'onKeydown($event)' },
  template: `
    <dms-toolbar [menuOpen]="menuOpen()" (menuToggle)="menuOpen.update((open) => !open)" />
    <!-- Always 4px high, so the page does not jump when the bar appears. -->
    <div class="h-1">
      @if (loading.visible()) {
        <mat-progress-bar mode="indeterminate" i18n-aria-label aria-label="Loading" />
      }
    </div>
    <dms-side-menu
      [open]="menuOpen()"
      [canAddDocuments]="auth.currentUser()?.canAddDocuments ?? false"
      [canManageDocTypes]="auth.currentUser()?.canManageDocTypes ?? false"
      (closed)="closeMenu()"
    />
    <main><router-outlet /></main>
  `,
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly loading = inject(LoadingService);
  protected readonly menuOpen = signal(false);

  private readonly toolbar = viewChild(Toolbar);

  /** Closing removes the focused menu from the page, so focus goes back to the hamburger. */
  protected closeMenu(): void {
    this.menuOpen.set(false);
    this.toolbar()?.focusMenuButton();
  }

  protected onKeydown(event: KeyboardEvent): void {
    // A widget that already handled the key (e.g. a Material dropdown closing on Escape) owns it.
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && this.menuOpen()) {
      this.closeMenu();
      return;
    }
    if (
      event.key !== '/' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isTypingTarget(event.target)
    ) {
      return;
    }
    const toolbar = this.toolbar();
    if (!toolbar) return;
    event.preventDefault();
    toolbar.focusSearch();
  }
}
