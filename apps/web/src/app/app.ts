import { afterNextRender, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { PageLoadProblem } from './core/layout/page-load-problem';
import { FocusGuide } from './core/a11y/focus-guide';

@Component({
  selector: 'vm-root',
  imports: [RouterOutlet, PageLoadProblem],
  templateUrl: './app.html',
})
export class App {
  constructor() {
    const focus = inject(FocusGuide);
    afterNextRender(() => focus.start());
  }
}
