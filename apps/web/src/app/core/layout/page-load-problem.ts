import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter } from 'rxjs';

import { VmButton } from '@vm-web/ui/button/vm-button';

import { PageLoadStore } from './page-load.store';

@Component({
  selector: 'vm-page-load-problem',
  imports: [TranslocoPipe, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-load-problem.html',
})
export class PageLoadProblem {
  private readonly location = inject(DOCUMENT).location;
  protected readonly failedUrl = inject(PageLoadStore).failedUrl;

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.failedUrl.set(null));
  }

  protected reload(url: string): void {
    this.location.assign(url);
  }
}
