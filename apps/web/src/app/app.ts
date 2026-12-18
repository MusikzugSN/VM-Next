import { afterNextRender, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { FocusGuide } from './core/a11y/focus-guide';

/** Root: only the router. Toasts live in the app shell (lazy), so ngx-sonner stays out of the initial bundle. */
@Component({
  selector: 'vm-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App {
  constructor() {
    const focus = inject(FocusGuide);
    afterNextRender(() => focus.start());
  }
}
