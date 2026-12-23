import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, type ActivatedRouteSnapshot, type CanActivateFn, type Route, type RouterStateSnapshot } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { childSegment, type AppPath } from '@vm-web/shared';

import { pathOrTabChanged, settleBeforeLeaving } from '../forms/pending-changes';
import { BrandingStore } from '../branding/branding.store';

export interface PageData {
  readonly titleKey: string;
  readonly sectionKey?: string;
  readonly sectionPath?: string;
  readonly parentKey?: string;
  readonly parentPath?: string;
}

export type Crumb = { key: string; path: string };
export type PageParent = { path: string; key?: string; name?: string };

export function page(titleKey: string, section?: Crumb, parent?: Crumb) {
  const separateParent = parent?.path === section?.path ? undefined : parent;
  const data: PageData = { titleKey, sectionKey: section?.key, sectionPath: section?.path, parentKey: separateParent?.key, parentPath: separateParent?.path };
  return { title: titleKey, data };
}

@Injectable({ providedIn: 'root' })
export class CurrentPage {
  readonly data = signal<PageData | null>(null);
  readonly name = signal<string | null>(null);
  readonly parents = signal<readonly PageParent[] | null>(null);
}

export function usePageParents(parents: () => readonly PageParent[] | null): void {
  const current = inject(CurrentPage);
  effect(() => current.parents.set(parents()));
  inject(DestroyRef).onDestroy(() => current.parents.set(null));
}

export function usePageName(name: () => string | null | undefined): void {
  const current = inject(CurrentPage);
  const title = inject(Title);
  const branding = inject(BrandingStore);
  const transloco = inject(TranslocoService);
  effect(() => {
    const value = name()?.trim() || null;
    current.name.set(value);
    if (value) title.setTitle(`${value} · ${branding.clubName() ?? transloco.translate<string>('app.name')}`);
  });
  inject(DestroyRef).onDestroy(() => current.name.set(null));
}

@Injectable()
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private readonly branding = inject(BrandingStore);
  private readonly current = inject(CurrentPage);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const data = deepestPageData(snapshot.root);
    this.current.data.set(data);
    const key = this.buildTitle(snapshot);
    const suffix: string = this.branding.clubName() ?? this.transloco.translate<string>('app.name');
    this.title.setTitle(key ? `${this.transloco.translate<string>(key)} · ${suffix}` : suffix);
  }
}

function deepestPageData(route: ActivatedRouteSnapshot): PageData | null {
  let found: PageData | null = null;
  for (let node: ActivatedRouteSnapshot | null = route; node; node = node.firstChild) {
    const data = node.data as Partial<PageData>;
    if (typeof data.titleKey === 'string') found = data as PageData;
  }
  return found;
}

export function guardedPageFactory(root: AppPath, section: Crumb, parents: Partial<Record<AppPath, Crumb>>) {
  return (path: AppPath, titleKey: string, guard: CanActivateFn, loadComponent: Route['loadComponent'], data: Record<string, unknown> = {}): Route => {
    const meta = page(titleKey, section, parents[path]);
    return { path: childSegment(path, root), canActivate: [guard], canDeactivate: [settleBeforeLeaving], runGuardsAndResolvers: pathOrTabChanged, title: meta.title, data: { ...meta.data, ...data }, loadComponent };
  };
}
