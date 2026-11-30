import { afterRenderEffect, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

@Component({
  imports: [MatIcon, RouterLink],
  selector: 'dms-side-menu',
  templateUrl: './side-menu.html',
})
export class SideMenu {
  readonly open = input.required<boolean>();
  /** Only users who may upload see the Upload entry. */
  readonly canUpload = input(false);
  /** Only admins of an active client see the Document Types entry. */
  readonly canManageDocTypes = input(false);
  readonly closed = output<void>();

  private readonly first = viewChild<ElementRef<HTMLElement>>('first');

  constructor() {
    // Keyboard users land on the first entry instead of tabbing through the toolbar.
    afterRenderEffect(() => {
      if (this.open()) this.first()?.nativeElement.focus();
    });
  }
}
