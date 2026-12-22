import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

const SCOPE_SELECTOR = 'form, [role="dialog"], [data-form-scope]';
const REQUIRED_SELECTOR = '[required], [aria-required="true"]';
const FIELD_SELECTOR =
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([readonly]), select, textarea:not([readonly]), [role="radiogroup"]';

export function showsRequiredHint(scope: ParentNode): boolean {
  const enabled = (selector: string) => [...scope.querySelectorAll(selector)].filter((el) => !el.matches(':disabled')).length;
  const required = enabled(REQUIRED_SELECTOR);
  return required > 0 && required < enabled(FIELD_SELECTOR);
}

@Component({
  selector: 'vm-required-hint',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  templateUrl: './required-hint.html',
})
export class RequiredHint {
  protected readonly visible = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const scope = host.parentElement?.closest(SCOPE_SELECTOR) ?? host.parentElement;
      if (!scope) return;
      const update = () => this.visible.set(showsRequiredHint(scope));
      update();
      const observer = new MutationObserver(update);
      observer.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['required', 'aria-required', 'readonly'] });
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
