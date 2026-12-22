const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function isVisible(element: Element): boolean {
  return element.getClientRects().length > 0;
}

export function focusElement(element: HTMLElement): void {
  if (!element.matches(FOCUSABLE) && !element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1');
  element.focus({ preventScroll: false });
}

export function focusFirstIn(element: HTMLElement): void {
  const inner = [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].find(isVisible);
  focusElement(element.matches(FOCUSABLE) || !inner ? element : inner);
}

export function listContainers(scope: Element): HTMLElement[] {
  const own = scope.matches('ul, ol, tbody') ? [scope as HTMLElement] : [];
  return [...own, ...scope.querySelectorAll<HTMLElement>('ul, ol, tbody')].filter((list) => isVisible(list) && list.children.length > 0);
}
